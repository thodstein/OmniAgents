import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bot,
  Brain,
  Check,
  GitBranch,
  Minimize2,
  Network,
  PauseCircle,
  Pin,
  Plus,
  Redo2,
  RefreshCw,
  Route,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Terminal,
  Undo2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { apiGet, apiPost, type OmniAppState } from '../api/client';
import { useRemoteBridge, type ExecutionMode, type MobilePersona } from '../hooks/useRemoteBridge';
import {
  createDefaultPermissionRules,
  extractThinkingBlock,
  filterPrimaryAndSubagentSessions,
  type SessionPermissionRule,
} from '../engine/agent_client_helpers';

interface DashboardAgentsSummaryProps {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
  onOpenAgentsTab: (sessionId?: string) => void;
  onOpenMobileClient?: (persona: MobilePersona) => void;
}

const MODES: Array<{ id: ExecutionMode; label: string }> = [
  { id: 'plan', label: 'Plan' },
  { id: 'agent', label: 'Agent' },
  { id: 'auto', label: 'Auto' },
  { id: 'ask', label: 'Ask' },
];

export const DashboardAgentsSummary: React.FC<DashboardAgentsSummaryProps> = ({
  state,
  onRefresh,
  onOpenAgentsTab,
  onOpenMobileClient,
}) => {
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [quickPrompt, setQuickPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [quickNote, setQuickNote] = useState<string | null>(null);
  const [configuredCodersCount, setConfiguredCodersCount] = useState<number | null>(null);
  const [totalCodersCount, setTotalCodersCount] = useState<number>(6);
  const [worktreesCount, setWorktreesCount] = useState<number>(0);
  const [syncingAllCoders, setSyncingAllCoders] = useState(false);
  const [showSubagents, setShowSubagents] = useState(false);
  const [cleaningSubagents, setCleaningSubagents] = useState(false);
  const [creatingQuickSession, setCreatingQuickSession] = useState(false);
  const [winSummary, setWinSummary] = useState<{ onlineNodes: number; executed: number; ramPct: number } | null>(null);

  const bridge = useRemoteBridge({
    persona: 'antigravity_mobile',
    autoConnectWs: true,
    onHitlUpdated: () => {
      void onRefresh();
    },
  });

  useEffect(() => {
    if (!selectedSessionId && bridge.sessions.length > 0) {
      setSelectedSessionId(bridge.sessions[0].id);
    }
  }, [bridge.sessions, selectedSessionId]);

  useEffect(() => {
    let cancelled = false;
    const loadConnectivity = async () => {
      const [codersRes, wtRes, winRes] = await Promise.allSettled([
        apiGet<{
          ok: boolean;
          configs?: Array<{ coder: string; existsInWorkspace?: boolean; alreadyConfigured?: boolean }>;
        }>('/api/coders/status'),
        apiGet<{ ok: boolean; worktrees?: Array<{ slug: string }> }>('/api/worktrees'),
        apiGet<{
          ok: boolean;
          stats?: { onlineNodes: number; executed: number };
          host?: { ramUsagePct: number };
        }>('/api/windows-agent/state'),
      ]);
      if (cancelled) return;
      if (codersRes.status === 'fulfilled' && Array.isArray(codersRes.value.configs)) {
        setTotalCodersCount(codersRes.value.configs.length || 6);
        const synced = codersRes.value.configs.filter((c) => c.alreadyConfigured || c.existsInWorkspace).length;
        setConfiguredCodersCount(synced);
      }
      if (wtRes.status === 'fulfilled' && Array.isArray(wtRes.value.worktrees)) {
        setWorktreesCount(wtRes.value.worktrees.length);
      }
      if (winRes.status === 'fulfilled' && winRes.value.stats && winRes.value.host) {
        setWinSummary({
          onlineNodes: winRes.value.stats.onlineNodes,
          executed: winRes.value.stats.executed,
          ramPct: winRes.value.host.ramUsagePct,
        });
      }
    };
    void loadConnectivity();
    return () => {
      cancelled = true;
    };
  }, []);

  const sessionGroup = useMemo(
    () =>
      filterPrimaryAndSubagentSessions(bridge.sessions, {
        showArchived: false,
        includeSubagents: showSubagents,
      }),
    [bridge.sessions, showSubagents],
  );

  const visibleSessions = sessionGroup.items;
  const subagentsCount = sessionGroup.subagentCount;

  const activeSession = useMemo(() => {
    const selected = bridge.sessions.find((s) => s.id === selectedSessionId);
    if (selected && !selected.archived) return selected;
    return visibleSessions[0] ?? bridge.sessions[0] ?? null;
  }, [bridge.sessions, selectedSessionId, visibleSessions]);

  const handleQuickCreateSession = async () => {
    if (creatingQuickSession) return;
    setCreatingQuickSession(true);
    try {
      const created = await bridge.createSession('antigravity', 'antigravity_mobile', undefined, {
        executionMode: 'agent',
      });
      setSelectedSessionId(created.id);
      setQuickNote(`Создана новая сессия: «${created.title}».`);
    } catch (err) {
      setQuickNote(`Ошибка создания сессии: ${(err as Error).message}`);
    } finally {
      setCreatingQuickSession(false);
    }
  };

  const handleArchiveIdleSubagents = async () => {
    if (cleaningSubagents || sessionGroup.cleanableSubagentIds.length === 0) return;
    setCleaningSubagents(true);
    try {
      await Promise.all(
        sessionGroup.cleanableSubagentIds.map((id) => bridge.updateSession(id, { archived: true })),
      );
      setQuickNote(`В архив перенесено завершённых субагентов: ${sessionGroup.cleanableSubagentIds.length}.`);
    } catch (err) {
      setQuickNote(`Ошибка очистки субагентов: ${(err as Error).message}`);
    } finally {
      setCleaningSubagents(false);
    }
  };

  const activeAccount = useMemo(
    () => state.accounts.find((a) => a.status === 'active') ?? state.accounts[0] ?? null,
    [state.accounts],
  );

  const latestAgentReply = useMemo(() => {
    if (!activeSession) return null;
    for (let i = activeSession.messages.length - 1; i >= 0; i--) {
      const m = activeSession.messages[i];
      if (m.role === 'agent') return m;
    }
    return null;
  }, [activeSession]);

  const parsedLatestReply = useMemo(
    () => (latestAgentReply ? extractThinkingBlock(latestAgentReply.content) : null),
    [latestAgentReply],
  );

  const pendingApprovals = useMemo(
    () => state.approvals.filter((a) => a.status === 'pending'),
    [state.approvals],
  );

  const runningSessionsCount = bridge.sessions.filter((s) => s.status === 'running').length;
  const totalPendingDiffs = bridge.sessions.reduce(
    (acc, s) => acc + s.diffProposals.filter((d) => d.status === 'pending').length,
    0,
  );
  const totalQueuedPrompts = bridge.sessions.reduce(
    (acc, s) => acc + (s.promptQueue?.length ?? 0),
    0,
  );
  const isShellPrompt = quickPrompt.trimStart().startsWith('!');

  const handleQuickSend = async (overrideText?: string) => {
    const text = (overrideText ?? quickPrompt).trim();
    if (!text || !activeSession || sending) return;
    setSending(true);
    if (!overrideText) setQuickPrompt('');
    setQuickNote(null);
    try {
      await bridge.sendSessionPrompt(activeSession.id, text);
    } catch (err) {
      setQuickNote(`Ошибка: ${(err as Error).message}`);
    } finally {
      setSending(false);
    }
  };

  const handleModeSwitch = async (mode: ExecutionMode) => {
    if (!activeSession) return;
    await bridge.updateSession(activeSession.id, { executionMode: mode });
    setQuickNote(`Режим «${activeSession.title.split('·')[0].trim()}» -> ${mode.toUpperCase()}`);
  };

  const handleQuickCompact = async () => {
    if (!activeSession) return;
    const res = await bridge.compactContext(activeSession.id);
    setQuickNote(
      res.compactedCount > 0
        ? `Сжат контекст: ${res.compactedCount} сообщ. (${res.tokensBefore} -> ${res.tokensAfter} ток.)`
        : 'История уже компактна.',
    );
  };

  const handleApproveHitlWithAllowRule = async (approvalId: string, commandOrAction: string) => {
    await bridge.decideHitl(approvalId, 'approved');
    if (activeSession) {
      const existing: SessionPermissionRule[] =
        Array.isArray(activeSession.permissionRules) && activeSession.permissionRules.length > 0
          ? activeSession.permissionRules
          : createDefaultPermissionRules();
      const firstTokens = commandOrAction.trim().split(/\s+/).slice(0, 2).join(' ');
      const pattern = firstTokens ? `shell:${firstTokens}*` : `shell:${commandOrAction.trim()}*`;
      if (!existing.some((r) => r.pattern === pattern && r.action === 'allow')) {
        await bridge.savePermissionRules(activeSession.id, [
          ...existing,
          {
            id: `perm-dash-${Date.now().toString(36)}`,
            pattern,
            action: 'allow',
            description: 'Разрешено из сводки дашборда',
          },
        ]);
      }
      setQuickNote(`HITL одобрено + правило Allow (${pattern}).`);
    }
  };

  const handleQuickVramPreempt = async () => {
    setQuickNote(null);
    try {
      await apiPost('/api/distill/train-and-exam', { preemptTest: true });
      setQuickNote('VRAM освобождён (Preempt выполнен).');
      await onRefresh();
    } catch (err) {
      setQuickNote(`Ошибка VRAM: ${(err as Error).message}`);
    }
  };

  const activeCombo = state.omniRoute?.config.defaultCombo || 'omniroute/auto-code';
  const omniRouteStrategy = state.omniRoute?.config.strategy || 'auto';
  const rtkPreCompressOn = Boolean(state.omniRoute?.config.rtkPreCompress);

  const handleSyncAllCoders = async () => {
    if (syncingAllCoders) return;
    setSyncingAllCoders(true);
    setQuickNote(null);
    try {
      const res = await apiPost<{ ok: boolean; syncedCount: number; totalCoders?: number; total?: number }>('/api/coders/sync-all', {
        useOmniRoute: true,
        omniRouteCombo: activeCombo,
      });
      const total = res.totalCoders ?? res.total ?? 6;
      setConfiguredCodersCount(res.syncedCount);
      setTotalCodersCount(total);
      setQuickNote(`Синхронизировано кодеров: ${res.syncedCount}/${total} (шлюз ${activeCombo}).`);
    } catch (err) {
      setQuickNote(`Ошибка синхронизации кодеров: ${(err as Error).message}`);
    } finally {
      setSyncingAllCoders(false);
    }
  };

  return (
    <section
      aria-label="Сводка по агентам и быстрое управление"
      className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden"
    >
      {/* Header Strip */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Сводка по агентам и быстрое управление
            </h2>
            <span
              className={`inline-flex items-center gap-1 text-xs font-mono ${
                bridge.wsState === 'connected'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {bridge.wsState === 'connected' ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {bridge.wsState === 'connected' ? 'WS онлайн' : 'WS переподкл.'}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex flex-wrap gap-x-1.5 gap-y-0.5">
            <span className="whitespace-nowrap">{bridge.sessions.length} сессий ({runningSessionsCount} акт.)</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{bridge.status?.liveWsClientsCount ?? 0} узл.</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{bridge.status?.hostDaemonsCount ?? 0} CLI</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{totalPendingDiffs} Diff</span>
            {totalQueuedPrompts > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">{totalQueuedPrompts} очередь</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{pendingApprovals.length} HITL</span>
            {winSummary && (
              <>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap text-sky-600 dark:text-sky-400">
                  Win:{winSummary.onlineNodes > 0 ? `${winSummary.onlineNodes} on` : `хост`} · RAM {winSummary.ramPct}%
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleQuickVramPreempt()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-500 whitespace-nowrap shrink-0"
          >
            <PauseCircle className="w-3.5 h-3.5 text-amber-500" />
            VRAM
          </button>
          {onOpenMobileClient && (
            <>
              <button
                type="button"
                onClick={() => onOpenMobileClient('antigravity_mobile')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-500 whitespace-nowrap shrink-0"
              >
                <Smartphone className="w-3.5 h-3.5 text-blue-500" />
                Antigravity Mobile
              </button>
              <button
                type="button"
                onClick={() => onOpenMobileClient('opencode_mobile')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-500 whitespace-nowrap shrink-0"
              >
                <Terminal className="w-3.5 h-3.5 text-emerald-500" />
                OpenCode Mobile
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onOpenAgentsTab(activeSession?.id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap shrink-0"
          >
            <span>Открыть пульт</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Connectivity & Gateway Strip */}
      <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17]/60 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <Route className="w-3.5 h-3.5 text-blue-500 shrink-0" />
            <span>Роутер:</span>
            <strong className="text-slate-900 dark:text-slate-100 font-semibold">{activeCombo}</strong>
            <span className="text-[11px] text-slate-400">
              ({omniRouteStrategy}{rtkPreCompressOn ? ' · RTK' : ''})
            </span>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">|</span>
          <span className="whitespace-nowrap">
            Кодеры:{' '}
            <strong className="text-emerald-700 dark:text-emerald-400 font-semibold">
              {configuredCodersCount !== null ? `${configuredCodersCount}/${totalCodersCount}` : `…/${totalCodersCount}`}
            </strong>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">|</span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <Network className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
            Субагенты: <strong className="text-slate-900 dark:text-slate-100 font-semibold">{subagentsCount}</strong>
          </span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">|</span>
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <GitBranch className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            Worktrees: <strong className="text-slate-900 dark:text-slate-100 font-semibold">{worktreesCount}</strong>
          </span>
          {activeAccount && (
            <>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">|</span>
              <span className="whitespace-nowrap">
                Квота 5ч:{' '}
                <strong className="text-blue-600 dark:text-blue-400 font-semibold">
                  {activeAccount.quota5hPct}%
                </strong>
              </span>
            </>
          )}
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">|</span>
          <span className="whitespace-nowrap">
            MCP: <strong className="text-slate-900 dark:text-slate-100 font-semibold">{state.mcpServers.length}</strong>
          </span>
        </div>
        <button
          type="button"
          onClick={() => void handleSyncAllCoders()}
          disabled={syncingAllCoders}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:border-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3 h-3 text-blue-500 ${syncingAllCoders ? 'animate-spin' : ''}`} />
          {syncingAllCoders ? 'Синхронизация...' : `Синхр. ${totalCodersCount} кодеров`}
        </button>
      </div>

      {/* Main 2-Column Body */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        {/* Left: Compact Agent Sessions Overview */}
        <div className="lg:col-span-5 divide-y divide-slate-200 dark:divide-slate-800">
          <div className="px-4 py-2 bg-slate-50/60 dark:bg-[#0B0F17]/50 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 font-mono text-slate-600 dark:text-slate-300">
              <span>Основные: {sessionGroup.primaryCount}</span>
              {subagentsCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowSubagents((v) => !v)}
                  className={`px-1.5 py-0.5 rounded border transition-colors ${
                    showSubagents
                      ? 'border-cyan-500 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-cyan-500/60'
                  }`}
                >
                  Субагенты: {subagentsCount} {showSubagents ? '(скрыть)' : '(показать)'}
                </button>
              )}
              {sessionGroup.cleanableSubagentIds.length > 0 && (
                <button
                  type="button"
                  disabled={cleaningSubagents}
                  onClick={() => void handleArchiveIdleSubagents()}
                  className="text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 hover:underline disabled:opacity-40"
                >
                  Архив ({sessionGroup.cleanableSubagentIds.length})
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={creatingQuickSession}
              onClick={() => void handleQuickCreateSession()}
              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium hover:underline disabled:opacity-40"
            >
              <Plus className="w-3 h-3" />
              Новая сессия
            </button>
          </div>
          {visibleSessions.slice(0, 5).map((sess) => {
            const isSelected = sess.id === activeSession?.id;
            const doneT = sess.todos.filter((t) => t.status === 'done').length;
            const ctxPct = Math.min(100, Math.round((sess.contextUsedTokens / (sess.contextLimitTokens || 200000)) * 100));
            return (
              <div
                key={sess.id}
                className={`px-4 py-3 flex items-center justify-between gap-2 transition-colors ${
                  isSelected ? 'bg-blue-50/60 dark:bg-blue-950/30' : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedSessionId(sess.id)}
                  className="flex-1 min-w-0 text-left"
                >
                  <div className="flex items-center gap-1.5">
                    {sess.pinned ? (
                      <Pin className="w-3.5 h-3.5 shrink-0 text-amber-500" />
                    ) : (
                      <Bot className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`} />
                    )}
                    {(sess.parentSessionId || sess.subagentRole) && (
                      <span className="px-1 py-0.2 rounded bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800/70 font-mono text-[10px] text-cyan-700 dark:text-cyan-300 shrink-0">
                        sub:{sess.subagentRole || 'task'}
                      </span>
                    )}
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {sess.title}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                    {sess.executionMode.toUpperCase()} · {sess.coder} · план {doneT}/{sess.todos.length} · ctx {ctxPct}%
                    {sess.autoAccept ? ' · Auto-Accept' : ''}
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label={sess.pinned ? `Открепить ${sess.title}` : `Закрепить ${sess.title}`}
                    onClick={() => void bridge.updateSession(sess.id, { pinned: !sess.pinned })}
                    className={`p-1 rounded transition-colors ${
                      sess.pinned
                        ? 'text-amber-500 hover:text-amber-600'
                        : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                    }`}
                  >
                    <Pin className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAgentsTab(sess.id)}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    Пульт →
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Quick Mode Switch + Command Dispatch + Last Reply + Urgent HITL */}
        <div className="lg:col-span-7 p-4 space-y-3">
          {activeSession && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="inline-flex p-0.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                {MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => void handleModeSwitch(m.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded transition-colors ${
                      activeSession.executionMode === m.id
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                <button
                  type="button"
                  onClick={async () => {
                    const next = !activeSession.autoAccept;
                    await bridge.updateSession(activeSession.id, { autoAccept: next });
                    setQuickNote(next ? 'Auto-Accept ВКЛ (deny приоритетнее).' : 'Auto-Accept ВЫКЛ.');
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border transition-colors ${
                    activeSession.autoAccept
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-emerald-500'
                  }`}
                >
                  <ShieldCheck className="w-3 h-3" />
                  Auto-Accept: {activeSession.autoAccept ? 'ВКЛ' : 'ВЫКЛ'}
                </button>
                <button
                  type="button"
                  disabled={(activeSession.undoStack?.length ?? 0) === 0}
                  onClick={async () => {
                    const res = await bridge.undoTurn(activeSession.id);
                    setQuickNote(res.ok ? 'Последний шаг отменён (Undo).' : 'Нет шагов для отмены.');
                  }}
                  aria-label="Отменить шаг (Undo)"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-500 disabled:opacity-40"
                >
                  <Undo2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={(activeSession.redoStack?.length ?? 0) === 0}
                  onClick={async () => {
                    const res = await bridge.redoTurn(activeSession.id);
                    setQuickNote(res.ok ? 'Шаг возвращён (Redo).' : 'Нет шагов для повтора.');
                  }}
                  aria-label="Вернуть шаг (Redo)"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500 disabled:opacity-40"
                >
                  <Redo2 className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleQuickCompact()}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500"
                >
                  <Minimize2 className="w-3 h-3" />
                  /compact
                </button>
              </div>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleQuickSend();
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <select
              aria-label="Выбрать агента для быстрой команды"
              value={activeSession?.id ?? ''}
              onChange={(e) => setSelectedSessionId(e.target.value)}
              className="sm:w-44 px-2.5 py-2 text-xs font-medium rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              {visibleSessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.pinned ? '★ ' : ''}{s.title.split('·')[0].trim()}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={quickPrompt}
              onChange={(e) => setQuickPrompt(e.target.value)}
              placeholder="Команда агенту (/status, /dag, !git status, /subagent или задача)..."
              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={sending || !quickPrompt.trim() || !activeSession}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              {sending ? 'Запуск...' : 'Выполнить'}
            </button>
          </form>

          {isShellPrompt && (
            <div className="px-2.5 py-1 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-[11px] font-mono text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
              <span className="truncate">!shell режим · DCG-песочница + матрица разрешений сессии</span>
              <span className="text-[10px] shrink-0">Bash</span>
            </div>
          )}

          {/* 1-Tap Quick Macros */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: '/status', cmd: '/status' },
              { label: '!git status', cmd: '!git status --short' },
              { label: '/dag Аудит', cmd: '/dag Провести аудит безопасности src' },
              { label: '/subagent explore', cmd: '/subagent explore /rg blake3' },
              { label: '/gitleaks src', cmd: '/gitleaks src' },
            ].map((m) => (
              <button
                key={m.label}
                type="button"
                onClick={() => void handleQuickSend(m.cmd)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px] text-slate-700 dark:text-slate-300 hover:border-blue-500 transition-colors"
              >
                <Terminal className="w-3 h-3 text-slate-400" />
                {m.label}
              </button>
            ))}
          </div>

          {quickNote && (
            <div className="text-xs text-emerald-700 dark:text-emerald-300 font-mono">{quickNote}</div>
          )}

          {/* Latest Live Agent Output Preview */}
          {latestAgentReply ? (
            <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                  <span>
                    Последний ответ · {latestAgentReply.coder} ({latestAgentReply.toolName ?? 'agent'})
                  </span>
                  {parsedLatestReply?.thinking && (
                    <span className="inline-flex items-center gap-0.5 text-indigo-500 dark:text-indigo-400 shrink-0">
                      <Brain className="w-3 h-3" />
                      Thinking
                    </span>
                  )}
                </span>
                <span className="tabular-nums shrink-0">
                  {latestAgentReply.durationMs ? `${latestAgentReply.durationMs} мс` : ''}
                  {latestAgentReply.toolCalls?.length ? ` · ${latestAgentReply.toolCalls.length} вызов.` : ''}
                </span>
              </div>
              <pre className="text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words line-clamp-3 font-sans">
                {parsedLatestReply?.answer || latestAgentReply.content}
              </pre>
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Отправьте команду выше — результат синхронизируется с вкладкой «Управление агентами» и мобильным клиентом.
            </div>
          )}

          {/* Urgent Pending HITL Quick Action */}
          {pendingApprovals.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
                <span className="text-slate-700 dark:text-slate-200 truncate font-mono">
                  HITL: {pendingApprovals[0].commandOrAction}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void bridge.decideHitl(pendingApprovals[0].id, 'approved')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                >
                  <Check className="w-3 h-3" />
                  1 раз
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleApproveHitlWithAllowRule(
                      pendingApprovals[0].id,
                      pendingApprovals[0].commandOrAction,
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap"
                >
                  <ShieldCheck className="w-3 h-3" />
                  Правило Allow
                </button>
                <button
                  type="button"
                  onClick={() => void bridge.decideHitl(pendingApprovals[0].id, 'rejected')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white text-xs font-medium"
                >
                  <X className="w-3 h-3" />
                  Нет
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
