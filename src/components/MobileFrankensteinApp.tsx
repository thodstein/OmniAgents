import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  AtSign,
  Bookmark,
  Bot,
  Brain,
  Check,
  Copy,
  Cpu,
  FolderGit2,
  GitFork,
  KeyRound,
  Layers,
  ListChecks,
  ListPlus,
  Mic,
  MicOff,
  Monitor,
  Pencil,
  Pin,
  Plus,
  QrCode,
  Radio,
  Redo2,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Undo2,
  Volume2,
  Wifi,
  WifiOff,
  Workflow,
  X,
} from 'lucide-react';
import {
  enqueueOfflineAction,
  flushOfflineQueue,
  loadOfflineQueueFromStorage,
  saveOfflineQueueToStorage,
  type OfflineQueuedAction,
} from '../engine/mobile_offline_queue';
import { apiGet, apiPost, type OmniAppState } from '../api/client';
import {
  useRemoteBridge,
  type ExecutionMode,
  type MobilePersona,
  type RemoteCoderKind,
  type WorkspaceFileChoice,
} from '../hooks/useRemoteBridge';
import {
  buildCompactDiffStats,
  buildMobileFollowUpChips,
  computeMobileSessionBadges,
  MOBILE_TERMINAL_KEYBAR,
  SLASH_COMMAND_CATALOG,
  type TerminalKeyDef,
} from '../engine/mobile_control_helpers';
import {
  createDefaultPermissionRules,
  extractThinkingBlock,
  type SessionPermissionRule,
  type SubagentRole,
} from '../engine/agent_client_helpers';
import {
  fireMobileNotification,
  playAlertChime,
  requestMobileNotificationPermission,
  triggerHaptic,
  useMobileTts,
  useMobileVoiceDictation,
  useMobileWakeLock,
} from './mobile/MobileVoiceAndAlerts';
import { MobileDiffViewer } from './mobile/MobileDiffViewer';
import { MobileWorkspaceSheet } from './mobile/MobileWorkspaceSheet';
import { MobileSessionSettingsDrawer } from './mobile/MobileSessionSettingsDrawer';
import { MobileWindowsPanel } from './mobile/MobileWindowsPanel';
import { MobilePowerToolsSheet, MobileSwarmQaCard } from './mobile/MobilePowerToolsSheet';
import { AgentWatchersPanel } from './AgentWatchersPanel';
import { AgentMarkdown } from './shared/AgentMarkdown';
import { PWAInstallButton } from './PWAInstallButton';
import { OfflineIndicator } from './OfflineIndicator';

interface MobileServerHealthConfig {
  geminiApiConfigured: boolean;
  appUrlConfigured: boolean;
  githubOAuthConfigured: boolean;
  githubTokenConfigured: boolean;
  antigravityProxyRunning: boolean;
  antigravityProxyPort: number;
  remoteBridgeWsEnabled: boolean;
  distBuilt: boolean;
}

interface MobileFrankensteinAppProps {
  appState: OmniAppState | null;
  initialPersona?: MobilePersona;
  onRefreshAppState: () => Promise<void>;
  onExitToDesktop: () => void;
}

type MobileTab = 'agents' | 'files' | 'dag' | 'terminal' | 'windows' | 'approvals';

const CODER_OPTIONS: Array<{ id: RemoteCoderKind; label: string; short: string }> = [
  { id: 'antigravity', label: 'Antigravity', short: 'AG' },
  { id: 'opencode', label: 'OpenCode', short: 'OC' },
  { id: 'claude_code', label: 'Claude Code', short: 'CC' },
  { id: 'omnicoder', label: 'OmniCoder', short: 'OM' },
  { id: 'cursor', label: 'Cursor', short: 'CR' },
  { id: 'codex', label: 'Codex CLI', short: 'CX' },
];

const PREFS_KEY = 'omniagents_mobile_prefs_v2';

function loadMobilePrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { alerts: false, haptics: true, sound: true, wakeLock: false };
    const parsed = JSON.parse(raw) as Partial<{ alerts: boolean; haptics: boolean; sound: boolean; wakeLock: boolean }>;
    return {
      alerts: Boolean(parsed.alerts),
      haptics: parsed.haptics !== false,
      sound: parsed.sound !== false,
      wakeLock: Boolean(parsed.wakeLock),
    };
  } catch {
    return { alerts: false, haptics: true, sound: true, wakeLock: false };
  }
}

export function MobileFrankensteinApp({
  appState,
  initialPersona = 'antigravity_mobile',
  onRefreshAppState,
  onExitToDesktop,
}: MobileFrankensteinAppProps) {
  const [persona, setPersona] = useState<MobilePersona>(initialPersona);
  const [tab, setTab] = useState<MobileTab>('agents');
  const [activeSessionId, setActiveSessionId] = useState<string>('');
  const [promptInput, setPromptInput] = useState('');
  const [sending, setSending] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedAction[]>(() => loadOfflineQueueFromStorage());

  // Mobile preferences (notifications, haptics, sound chime, Wake Lock)
  const [prefs, setPrefs] = useState(loadMobilePrefs);
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );
  const wakeLock = useMobileWakeLock(prefs.wakeLock);

  // Drawers & Modals
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);
  const [showConnectSheet, setShowConnectSheet] = useState(false);
  const [showNewSession, setShowNewSession] = useState(false);

  // DAG & Fleet mobile controls
  const [dagGoal, setDagGoal] = useState('Провести аудит безопасности src и проверить BLAKE3 целостность');
  const [newTodoDraft, setNewTodoDraft] = useState('');
  const [checkpointLabelDraft, setCheckpointLabelDraft] = useState('');
  const [dagBusy, setDagBusy] = useState(false);
  const [dagFeedback, setDagFeedback] = useState<string | null>(null);

  // Terminal tab + command history
  const [ptyCmd, setPtyCmd] = useState('rg blake3Hex');
  const [ptyBusy, setPtyBusy] = useState(false);
  const [ptyHistory, setPtyHistory] = useState<string[]>(['rg blake3Hex', 'git status --short', 'node -v']);
  const [ptyHistIdx, setPtyHistIdx] = useState<number>(-1);

  // Pairing / Connect sheet
  const [pinInput, setPinInput] = useState('');
  const [customDevName, setCustomDevName] = useState('Мой смартфон');
  const [pairFeedback, setPairFeedback] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Sessions & messages UI state
  const [newSessionCoder, setNewSessionCoder] = useState<RemoteCoderKind>('antigravity');
  const [expandedToolIds, setExpandedToolIds] = useState<Record<string, boolean>>({});
  const [mobileNotice, setMobileNotice] = useState<string | null>(null);
  const [showArchivedSessions, setShowArchivedSessions] = useState(false);
  const [sessionSearchOpen, setSessionSearchOpen] = useState(false);
  const [sessionSearchQuery, setSessionSearchQuery] = useState('');
  const [handoffTargetId, setHandoffTargetId] = useState('');
  const [newPermPattern, setNewPermPattern] = useState('');
  const [newPermAction, setNewPermAction] = useState<SessionPermissionRule['action']>('allow');
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingMessageText, setEditingMessageText] = useState('');
  const [winHitlCount, setWinHitlCount] = useState(0);
  const [showPowerTools, setShowPowerTools] = useState(false);
  const [powerToolsTab, setPowerToolsTab] = useState<'templates' | 'search' | 'bookmarks' | 'guardrails'>('templates');
  const [bookmarksVersion, setBookmarksVersion] = useState(0);

  const handleBookmarkMessage = async (messageId: string) => {
    if (!activeSession) return;
    try {
      await apiPost('/api/remote/bookmarks', {
        sessionId: activeSession.id,
        messageId,
        tag: 'important',
      });
      setBookmarksVersion((v) => v + 1);
      setMobileNotice('Сохранено в закладки (синхр. с Desktop).');
    } catch (err) {
      setMobileNotice(`Ошибка закладки: ${(err as Error).message}`);
    }
  };

  const handleExtractTodosFromMessage = async (messageId: string) => {
    if (!activeSession) return;
    try {
      const res = await apiPost<{ ok: boolean; addedCount: number }>('/api/agents/extract-todos', {
        sessionId: activeSession.id,
        messageId,
      });
      await bridge.refreshStatus();
      setMobileNotice(
        res.addedCount > 0
          ? `В план добавлено шагов: ${res.addedCount}.`
          : 'Новых шагов в сообщении не найдено.',
      );
    } catch (err) {
      setMobileNotice(`Ошибка извлечения TODO: ${(err as Error).message}`);
    }
  };

  // Mobile @file context picker
  const [mobileFilePickerOpen, setMobileFilePickerOpen] = useState(false);
  const [mobileFileQuery, setMobileFileQuery] = useState('');
  const [mobileFileResults, setMobileFileResults] = useState<WorkspaceFileChoice[]>([]);
  const [mobileFileBusy, setMobileFileBusy] = useState(false);

  // Mobile chat search, file:line jump target, and live server health status
  const [chatSearchOpen, setChatSearchOpen] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');
  const [fileJumpTarget, setFileJumpTarget] = useState<{ path: string; line?: number } | null>(null);
  const [serverHealthCfg, setServerHealthCfg] = useState<MobileServerHealthConfig | null>(null);
  const [serverHealthMeta, setServerHealthMeta] = useState<{ appVersion: string; uptimeSec: number; rssMb: number } | null>(null);
  const [serverHealthBusy, setServerHealthBusy] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const prevStatusBySessionRef = useRef<Record<string, string>>({});
  const prevHitlCountRef = useRef<number>(0);

  const updatePrefs = useCallback((patch: Partial<typeof prefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const bridge = useRemoteBridge({
    persona,
    autoConnectWs: true,
    onHitlUpdated: () => {
      void onRefreshAppState();
    },
  });

  // Voice dictation (Web Speech API)
  const voiceBaseRef = useRef('');
  const voice = useMobileVoiceDictation((transcript, isFinal) => {
    if (isFinal) {
      const next = `${voiceBaseRef.current}${voiceBaseRef.current ? ' ' : ''}${transcript}`.trim();
      voiceBaseRef.current = next;
      setPromptInput(next);
    } else {
      const preview = `${voiceBaseRef.current}${voiceBaseRef.current ? ' ' : ''}${transcript}`.trim();
      setPromptInput(preview);
    }
  });

  // TTS read-aloud
  const tts = useMobileTts();

  // Select first matching session automatically
  useEffect(() => {
    if (!bridge.sessions.length) return;
    if (!activeSessionId || !bridge.sessions.some((s) => s.id === activeSessionId)) {
      const preferred =
        bridge.sessions.find((s) => s.persona === persona) ?? bridge.sessions[0];
      setActiveSessionId(preferred.id);
    }
  }, [bridge.sessions, activeSessionId, persona]);

  const activeSession = useMemo(
    () => bridge.sessions.find((s) => s.id === activeSessionId) ?? bridge.sessions[0] ?? null,
    [bridge.sessions, activeSessionId],
  );

  const archivedSessionsCount = useMemo(
    () => bridge.sessions.filter((s) => Boolean(s.archived)).length,
    [bridge.sessions],
  );

  const visibleSessions = useMemo(() => {
    const q = sessionSearchQuery.trim().toLowerCase();
    const filtered = bridge.sessions.filter((s) => {
      if (!showArchivedSessions && s.archived && s.id !== activeSession?.id) return false;
      if (q && s.id !== activeSession?.id) {
        const hay = `${s.title} ${s.coder} ${s.subagentRole || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return [...filtered].sort((a, b) => {
      const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      if (pinDiff !== 0) return pinDiff;
      return 0;
    });
  }, [bridge.sessions, showArchivedSessions, sessionSearchQuery, activeSession?.id]);

  const activeAccount = useMemo(() => {
    const list = appState?.accounts ?? [];
    return list.find((a) => a.status === 'active') ?? list[0] ?? null;
  }, [appState?.accounts]);

  const pendingApprovals = useMemo(
    () => (appState?.approvals ?? []).filter((a) => a.status === 'pending'),
    [appState?.approvals],
  );

  const allPendingDiffs = useMemo(
    () =>
      bridge.sessions.flatMap((s) =>
        s.diffProposals
          .filter((d) => d.status === 'pending')
          .map((d) => ({ sessionId: s.id, sessionTitle: s.title, proposal: d })),
      ),
    [bridge.sessions],
  );

  const badges = useMemo(
    () => computeMobileSessionBadges(bridge.sessions, pendingApprovals.length),
    [bridge.sessions, pendingApprovals.length],
  );

  const activeDiffStats = useMemo(
    () => buildCompactDiffStats(activeSession?.diffProposals ?? []),
    [activeSession?.diffProposals],
  );

  const isShellMode = promptInput.trimStart().startsWith('!');

  // Trigger notifications, haptics, sound chime when agent finishes or new HITL arrives
  useEffect(() => {
    for (const s of bridge.sessions) {
      const prev = prevStatusBySessionRef.current[s.id];
      if (prev === 'running' && s.status === 'idle') {
        if (prefs.haptics) triggerHaptic([35, 30, 35]);
        if (prefs.sound) playAlertChime('done');
        if (prefs.alerts && (document.visibilityState !== 'visible' || s.id !== activeSessionId)) {
          const lastMsg = s.messages[s.messages.length - 1];
          fireMobileNotification(`${s.coder} завершил задачу`, lastMsg?.content || s.title);
        }
      }
      prevStatusBySessionRef.current[s.id] = s.status;
    }
  }, [bridge.sessions, prefs.alerts, prefs.haptics, prefs.sound, activeSessionId]);

  useEffect(() => {
    if (pendingApprovals.length > prevHitlCountRef.current) {
      const newest = pendingApprovals[0];
      if (prefs.haptics) triggerHaptic([60, 40, 60]);
      if (prefs.sound) playAlertChime('hitl');
      if (prefs.alerts) {
        fireMobileNotification('Требуется HITL-подтверждение', newest?.commandOrAction || 'Новое опасное действие');
      }
    }
    prevHitlCountRef.current = pendingApprovals.length;
  }, [pendingApprovals, prefs.alerts, prefs.haptics, prefs.sound]);

  const activeLiveSteps = activeSession ? (bridge.liveStepsBySession[activeSession.id] ?? []) : [];

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages.length, bridge.streamingChunkBySession, activeLiveSteps.length]);

  useEffect(() => {
    if (!mobileFilePickerOpen) return;
    let cancelled = false;
    setMobileFileBusy(true);
    const timer = window.setTimeout(async () => {
      try {
        const files = await bridge.searchWorkspaceFiles(mobileFileQuery, 16);
        if (!cancelled) setMobileFileResults(files);
      } catch {
        if (!cancelled) setMobileFileResults([]);
      } finally {
        if (!cancelled) setMobileFileBusy(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mobileFilePickerOpen, mobileFileQuery, bridge.searchWorkspaceFiles]);

  // Fetch live server configStatus whenever the Connect/QR sheet is opened
  useEffect(() => {
    if (!showConnectSheet) return;
    let cancelled = false;
    setServerHealthBusy(true);
    void apiGet<{
      appVersion?: string;
      uptimeSec?: number;
      rssMb?: number;
      configStatus?: MobileServerHealthConfig;
    }>('/api/health')
      .then((res) => {
        if (cancelled) return;
        if (res.configStatus) setServerHealthCfg(res.configStatus);
        if (typeof res.uptimeSec === 'number') {
          setServerHealthMeta({
            appVersion: res.appVersion || 'v8.1',
            uptimeSec: res.uptimeSec,
            rssMb: res.rssMb ?? 0,
          });
        }
      })
      .catch(() => {
        if (!cancelled) setServerHealthCfg(null);
      })
      .finally(() => {
        if (!cancelled) setServerHealthBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showConnectSheet]);

  const isOpenCode = persona === 'opencode_mobile';
  const accentBg = isOpenCode ? 'bg-emerald-600' : 'bg-blue-600';
  const accentBgHover = isOpenCode ? 'hover:bg-emerald-700' : 'hover:bg-blue-700';
  const accentBorder = isOpenCode ? 'border-emerald-500/50' : 'border-blue-500/50';
  const accentText = isOpenCode ? 'text-emerald-400' : 'text-blue-400';

  const quickChips = isOpenCode
    ? [
        { label: '/git', prompt: '/git' },
        { label: '/typecheck', prompt: '/typecheck' },
        { label: '/test', prompt: '/test' },
        { label: '/rg blake3Hex', prompt: '/rg blake3Hex' },
        { label: '/coders', prompt: '/coders' },
        { label: '/mcp', prompt: '/mcp' },
        { label: '/help', prompt: '/help' },
      ]
    : [
        { label: '/git', prompt: '/git' },
        { label: '/typecheck', prompt: '/typecheck' },
        { label: '/coders', prompt: '/coders' },
        { label: '/mcp', prompt: '/mcp' },
        { label: '/dag Аудит', prompt: '/dag Провести аудит безопасности и проверить 5 фаз DAG' },
        { label: '/status', prompt: '/status' },
        { label: '/help', prompt: '/help' },
      ];

  const mobileSlashSuggestions = useMemo(() => {
    const trimmed = promptInput.trimStart();
    if (!trimmed.startsWith('/') || trimmed.includes(' ')) return [];
    const q = trimmed.toLowerCase();
    return SLASH_COMMAND_CATALOG.filter((s) => s.cmd.startsWith(q)).slice(0, 6);
  }, [promptInput]);

  const handleSendPrompt = async (overrideText?: string) => {
    const text = (overrideText ?? promptInput).trim();
    if (!text || !activeSession || sending) return;
    if (voice.listening) voice.stop();
    setSending(true);
    if (!overrideText) {
      setPromptInput('');
      voiceBaseRef.current = '';
    }
    const queueOffline = () => {
      setOfflineQueue((prev) => {
        const next = enqueueOfflineAction(prev, {
          idempotencyKey: `prompt:${activeSession.id}:${text}`,
          kind: 'send_prompt',
          sessionId: activeSession.id,
          payload: { text },
        });
        saveOfflineQueueToStorage(next);
        return next;
      });
      setMobileNotice('Нет связи — задача сохранена в офлайн-очередь и уйдёт при подключении.');
    };
    try {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        queueOffline();
        return;
      }
      await bridge.sendSessionPrompt(activeSession.id, text);
    } catch {
      queueOffline();
    } finally {
      setSending(false);
    }
  };

  // Auto-flush offline queue when WebSocket reconnects
  useEffect(() => {
    if (bridge.wsState !== 'connected' || offlineQueue.length === 0) return;
    let cancelled = false;
    void (async () => {
      const res = await flushOfflineQueue(offlineQueue, async (item) => {
        if (item.kind === 'send_prompt') {
          await bridge.sendSessionPrompt(item.sessionId, String(item.payload.text ?? ''));
        } else if (item.kind === 'resolve_approval') {
          await bridge.decideHitl(
            String(item.payload.approvalId ?? ''),
            item.payload.decision === 'rejected' ? 'rejected' : 'approved',
          );
        }
      });
      if (cancelled) return;
      saveOfflineQueueToStorage(res.remaining);
      setOfflineQueue(res.remaining);
      if (res.sent.length > 0) {
        setMobileNotice(`Офлайн-очередь синхронизирована: отправлено ${res.sent.length}.`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bridge.wsState]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaveEditAndResend = async (messageId: string) => {
    if (!activeSession || sending) return;
    const edited = editingMessageText.trim();
    if (!edited) return;
    setEditingMessageId(null);
    setEditingMessageText('');
    setSending(true);
    try {
      await bridge.revertToMessage(activeSession.id, messageId, false);
      await bridge.sendSessionPrompt(activeSession.id, edited);
    } finally {
      setSending(false);
    }
  };

  const handleApproveHitlWithAllowRule = async (approvalId: string, commandOrAction: string) => {
    await bridge.decideHitl(approvalId, 'approved');
    if (activeSession) {
      const existing: SessionPermissionRule[] =
        Array.isArray(activeSession.permissionRules) && activeSession.permissionRules.length > 0
          ? activeSession.permissionRules
          : createDefaultPermissionRules();
      const firstToken = commandOrAction.trim().split(/\s+/).slice(0, 2).join(' ');
      const pattern = firstToken ? `shell:${firstToken}*` : `shell:${commandOrAction.trim()}*`;
      if (!existing.some((r) => r.pattern === pattern && r.action === 'allow')) {
        await bridge.savePermissionRules(activeSession.id, [
          ...existing,
          {
            id: `perm-hitl-${Date.now().toString(36)}`,
            pattern,
            action: 'allow',
            description: 'Разрешено из Mobile HITL',
          },
        ]);
      }
      setMobileNotice(`Одобрено + правило Allow (${pattern})`);
    }
  };

  const handleToggleVoice = () => {
    if (!voice.listening) {
      voiceBaseRef.current = promptInput.trim();
    }
    voice.toggle();
  };

  const handleCreateSession = async () => {
    const created = await bridge.createSession(newSessionCoder, persona);
    setActiveSessionId(created.id);
    setShowNewSession(false);
  };

  const handleRunDagFromMobile = async () => {
    if (!dagGoal.trim() || dagBusy) return;
    setDagBusy(true);
    setDagFeedback(null);
    try {
      if (activeSession) {
        await bridge.sendSessionPrompt(activeSession.id, `/dag ${dagGoal.trim()}`);
        setDagFeedback('5-фазный DAG запущен и результат отправлен в тред агента.');
        setTab('agents');
      }
    } catch (err) {
      setDagFeedback(`Ошибка: ${(err as Error).message}`);
    } finally {
      setDagBusy(false);
    }
  };

  const handleBroadcastAll = async () => {
    if (!dagGoal.trim() || dagBusy || bridge.sessions.length === 0) return;
    setDagBusy(true);
    setDagFeedback(null);
    try {
      const ids = bridge.sessions.map((s) => s.id);
      const res = await bridge.broadcastPrompt(ids, dagGoal.trim());
      setDagFeedback(`Разослано ${res.dispatched} сессиям (успешно: ${res.succeeded}).`);
      if (prefs.haptics) triggerHaptic([30, 20, 30]);
    } catch (err) {
      setDagFeedback(`Ошибка рассылки: ${(err as Error).message}`);
    } finally {
      setDagBusy(false);
    }
  };

  const handleSpawnMobileSubagentSwarm = async () => {
    if (!dagGoal.trim() || dagBusy || !activeSession) return;
    setDagBusy(true);
    setDagFeedback(null);
    try {
      const goalText = dagGoal.trim();
      const targets: Array<{ role: SubagentRole; task: string }> = [
        { role: 'security', task: '/gitleaks src' },
        { role: 'explore', task: `/rg ${goalText.split(/\s+/)[0] || 'blake3'}` },
        { role: 'plan', task: `[Swarm Plan] ${goalText.slice(0, 120)}` },
        { role: 'test', task: '/typecheck' },
      ];
      const results = await Promise.allSettled(
        targets.map((t) =>
          bridge.spawnSubagent(activeSession.id, { role: t.role, task: t.task, autoRun: true }),
        ),
      );
      const okCount = results.filter((r) => r.status === 'fulfilled').length;
      setDagFeedback(`Рой субагентов запущен: ${okCount}/4 дочерних агентов (security, explore, plan, test).`);
      if (prefs.haptics) triggerHaptic([30, 20, 30]);
      setTab('agents');
    } catch (err) {
      setDagFeedback(`Ошибка роя субагентов: ${(err as Error).message}`);
    } finally {
      setDagBusy(false);
    }
  };

  const handleSpawnSwarmWorker = async () => {
    if (!dagGoal.trim() || dagBusy) return;
    setDagBusy(true);
    setDagFeedback(null);
    try {
      await apiPost('/api/fleet/tasks', {
        title: `[Mobile] ${dagGoal.trim()}`,
        coder: isOpenCode ? 'opencode' : 'antigravity',
        topology: 'Pipeline',
      });
      await onRefreshAppState();
      setDagFeedback('Воркер успешно запущен во флоте OmniAgents OS.');
    } catch (err) {
      setDagFeedback(`Ошибка запуска воркера: ${(err as Error).message}`);
    } finally {
      setDagBusy(false);
    }
  };

  const handleExecPty = async (overrideCmd?: string) => {
    const cmd = (overrideCmd ?? ptyCmd).trim();
    if (!cmd || ptyBusy) return;
    setPtyBusy(true);
    setPtyHistory((prev) => [cmd, ...prev.filter((c) => c !== cmd)].slice(0, 25));
    setPtyHistIdx(-1);
    try {
      await bridge.execPty(cmd);
      await onRefreshAppState();
    } finally {
      setPtyBusy(false);
    }
  };

  const handleTerminalKey = (key: TerminalKeyDef) => {
    if (key.action === 'insert') {
      setPtyCmd((prev) => `${prev}${key.value}`);
    } else if (key.action === 'run') {
      setPtyCmd(key.value);
      void handleExecPty(key.value);
    } else if (key.action === 'clear_input') {
      setPtyCmd('');
    } else if (key.action === 'interrupt') {
      setPtyCmd('');
      if (activeSession?.status === 'running') {
        void bridge.stopSession(activeSession.id);
      }
      if (prefs.haptics) triggerHaptic([40]);
    } else if (key.action === 'history_up') {
      if (ptyHistory.length === 0) return;
      const next = Math.min(ptyHistory.length - 1, ptyHistIdx + 1);
      setPtyHistIdx(next);
      setPtyCmd(ptyHistory[next]);
    } else if (key.action === 'history_down') {
      if (ptyHistIdx <= 0) {
        setPtyHistIdx(-1);
        setPtyCmd('');
        return;
      }
      const next = ptyHistIdx - 1;
      setPtyHistIdx(next);
      setPtyCmd(ptyHistory[next]);
    }
  };

  const handleActivateAccount = async (accountId: string) => {
    await apiPost('/api/switch/activate', { accountId });
    await onRefreshAppState();
  };

  const handleClaimPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinInput.trim()) return;
    setPairFeedback(null);
    try {
      await bridge.claimByPin(pinInput.trim(), customDevName.trim() || 'OmniMobile', persona);
      setPinInput('');
      setPairFeedback('PIN подтверждён! Новая WebSocket-сессия устройства активна.');
    } catch (err) {
      setPairFeedback(`Ошибка PIN: ${(err as Error).message}`);
    }
  };

  const handleToggleAlerts = async () => {
    if (prefs.alerts) {
      updatePrefs({ alerts: false });
      return;
    }
    const perm = await requestMobileNotificationPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      updatePrefs({ alerts: true });
      fireMobileNotification('OmniAgents Mobile', 'Push-уведомления включены.');
    } else {
      setMobileNotice(
        perm === 'unsupported'
          ? 'Уведомления браузера не поддерживаются в этом контексте.'
          : 'Разрешите уведомления в настройках браузера.',
      );
    }
  };

  const copyText = (id: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const activeStreamingChunk = activeSession ? bridge.streamingChunkBySession[activeSession.id] : '';

  return (
    <div className="dark h-[100dvh] w-full overflow-hidden bg-[#070A10] text-slate-100 flex flex-col">
      <OfflineIndicator />

      {/* Centered mobile shell on wide screens, true edge-to-edge full screen on phones */}
      <div className="flex-1 min-h-0 w-full max-w-xl mx-auto flex flex-col bg-[#0B0F17] sm:border-x sm:border-slate-800/80">
        {/* Top App Bar */}
        <header className="shrink-0 px-3 pt-2.5 pb-2 border-b border-slate-800 bg-[#0E131F] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={onExitToDesktop}
                aria-label="Вернуться в Desktop OmniAgents OS"
                className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-slate-700 bg-slate-900 text-xs text-slate-300 hover:text-white shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Desktop</span>
              </button>
              <div className="min-w-0">
                <div className="text-sm font-bold tracking-tight text-white truncate">
                  {isOpenCode ? 'Omni OpenCode Mobile' : 'Omni Antigravity Mobile'}
                </div>
                <div className="text-[10px] font-mono text-slate-400 truncate">
                  Mobile Edition · {bridge.deviceName} · {bridge.status?.hostId ?? 'connecting...'}
                  {offlineQueue.length > 0 ? ` · очередь ${offlineQueue.length}` : ''}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowConnectSheet(true)}
                aria-label="QR-сопряжение, PWA и устройства"
                className="p-1.5 rounded-md border border-slate-700 bg-slate-900 text-cyan-300 hover:border-cyan-500 hover:text-white"
              >
                <QrCode className="w-3.5 h-3.5" />
              </button>
              <span
                data-testid="mobile-ws-badge"
                className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-mono border ${
                  bridge.wsState === 'connected'
                    ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-300'
                    : 'bg-amber-950/60 border-amber-700/70 text-amber-300'
                }`}
              >
                {bridge.wsState === 'connected' ? (
                  <Wifi className="w-3 h-3" />
                ) : (
                  <WifiOff className="w-3 h-3" />
                )}
                <span>{bridge.wsState === 'connected' ? `WS (${bridge.status?.liveWsClientsCount ?? 1})` : 'WS...'}</span>
              </span>
            </div>
          </div>

          {/* 2-Persona Frankenstein Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-0.5 rounded-lg bg-slate-950 border border-slate-800">
            <button
              type="button"
              onClick={() => setPersona('antigravity_mobile')}
              className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors flex items-center justify-center gap-1.5 ${
                !isOpenCode
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Antigravity Mobile</span>
            </button>
            <button
              type="button"
              onClick={() => setPersona('opencode_mobile')}
              className={`py-1.5 px-2 rounded-md text-xs font-medium transition-colors flex items-center justify-center gap-1.5 ${
                isOpenCode
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">OpenCode Mobile</span>
            </button>
          </div>
        </header>

        {/* Main Scrollable Tab Body */}
        <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* TAB 1: AGENTS CHAT & MULTI-SESSION THREAD */}
          {tab === 'agents' && (
            <div className="flex-1 min-h-0 flex flex-col">
              {/* Session Selector Strip + Search */}
              {sessionSearchOpen && (
                <div className="shrink-0 px-3 py-1.5 border-b border-slate-800/80 bg-[#090D16] flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={sessionSearchQuery}
                    onChange={(e) => setSessionSearchQuery(e.target.value)}
                    placeholder="Поиск по сессиям, кодерам, sub:роли..."
                    aria-label="Поиск по сессиям"
                    className="flex-1 min-w-0 bg-transparent text-xs text-white placeholder-slate-500 focus:outline-none"
                  />
                  {sessionSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setSessionSearchQuery('')}
                      className="text-slate-400 hover:text-white text-[10px] font-mono"
                    >
                      Сброс
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSessionSearchOpen(false);
                      setSessionSearchQuery('');
                    }}
                    className="p-0.5 text-slate-400 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              <div className="shrink-0 px-3 py-2 border-b border-slate-800/80 bg-[#0C111B] flex items-center gap-1.5 overflow-x-auto">
                {bridge.sessions.length > 3 && (
                  <button
                    type="button"
                    aria-label="Поиск по сессиям"
                    onClick={() => setSessionSearchOpen((v) => !v)}
                    className={`shrink-0 p-1.5 rounded-md border ${
                      sessionSearchOpen
                        ? 'bg-cyan-950/60 border-cyan-600 text-cyan-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5" />
                  </button>
                )}
                {visibleSessions.map((sess) => {
                  const selected = sess.id === activeSession?.id;
                  return (
                    <button
                      key={sess.id}
                      type="button"
                      onClick={() => setActiveSessionId(sess.id)}
                      className={`shrink-0 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors flex items-center gap-1.5 ${
                        selected
                          ? `${accentBg} border-transparent text-white`
                          : sess.archived
                            ? 'bg-slate-950 border-slate-800/80 text-slate-400 hover:border-slate-700'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {sess.pinned ? (
                        <Pin className="w-3 h-3 text-amber-300 shrink-0" />
                      ) : (
                        <Bot className="w-3.5 h-3.5 shrink-0" />
                      )}
                      {sess.parentSessionId && (
                        <span className="px-1 py-0.2 rounded bg-slate-950/70 text-[9px] font-mono text-cyan-300 shrink-0">
                          sub:{sess.subagentRole || 'task'}
                        </span>
                      )}
                      <span className="max-w-[125px] truncate">{sess.title.split('·')[0].trim()}</span>
                      {sess.status === 'running' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-pulse shrink-0" />
                      )}
                      {sess.daemonDeviceId && (
                        <Radio className="w-3 h-3 text-emerald-300 shrink-0" />
                      )}
                    </button>
                  );
                })}
                {archivedSessionsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowArchivedSessions((v) => !v)}
                    aria-label={showArchivedSessions ? 'Скрыть архивные сессии' : 'Показать архивные сессии'}
                    className={`shrink-0 px-2 py-1.5 rounded-md border text-[10px] font-mono inline-flex items-center gap-1 ${
                      showArchivedSessions
                        ? 'bg-indigo-950/60 border-indigo-600 text-indigo-200'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Archive className="w-3 h-3 shrink-0" />
                    <span>{archivedSessionsCount}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowNewSession(true)}
                  aria-label="Создать новую сессию агента"
                  className="shrink-0 p-1.5 rounded-md border border-dashed border-slate-700 text-slate-300 hover:border-blue-500 hover:text-white"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Active Session Mode + Controls Strip */}
              {activeSession && (
                <div className="shrink-0 px-3 py-1.5 bg-slate-950/80 border-b border-slate-800/60 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
                    <span className="truncate">
                      {activeSession.coder} · {activeSession.model}
                    </span>
                    <span className={`shrink-0 tabular-nums ${activeSession.status === 'running' ? 'text-amber-400' : accentText}`}>
                      ctx {Math.min(100, Math.round((activeSession.contextUsedTokens / (activeSession.contextLimitTokens || 200000)) * 100))}%
                      {' · '}
                      {activeSession.status === 'running' ? 'в работе' : 'готов'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="inline-flex p-0.5 rounded bg-slate-900 border border-slate-800">
                      {(['plan', 'agent', 'auto', 'ask'] as ExecutionMode[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => void bridge.updateSession(activeSession.id, { executionMode: m })}
                          className={`px-2 py-0.5 text-[10px] font-semibold uppercase rounded transition-colors ${
                            activeSession.executionMode === m
                              ? `${accentBg} text-white`
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={(activeSession.undoStack?.length ?? 0) === 0}
                        onClick={async () => {
                          const res = await bridge.undoTurn(activeSession.id);
                          setMobileNotice(res.ok ? 'Последний шаг отменён (Undo).' : 'Нет шагов для отмены.');
                        }}
                        aria-label="Отменить последний шаг (Undo)"
                        title="Отменить шаг (Undo)"
                        className="p-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:border-amber-500 hover:text-white disabled:opacity-35"
                      >
                        <Undo2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={(activeSession.redoStack?.length ?? 0) === 0}
                        onClick={async () => {
                          const res = await bridge.redoTurn(activeSession.id);
                          setMobileNotice(res.ok ? 'Шаг возвращён (Redo).' : 'Нет шагов для повтора.');
                        }}
                        aria-label="Вернуть отменённый шаг (Redo)"
                        title="Вернуть шаг (Redo)"
                        className="p-1 rounded border border-slate-800 bg-slate-900 text-slate-300 hover:border-emerald-500 hover:text-white disabled:opacity-35"
                      >
                        <Redo2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setChatSearchOpen((v) => {
                            if (v) setChatSearchQuery('');
                            return !v;
                          });
                        }}
                        aria-label="Поиск по сообщениям"
                        className={`p-1 rounded border text-[10px] transition-colors ${
                          chatSearchOpen
                            ? `${accentBg} border-transparent text-white`
                            : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-cyan-500'
                        }`}
                      >
                        <Search className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowSettingsDrawer(true)}
                        aria-label="Настройки сессии, субагенты и разрешения"
                        className="inline-flex items-center gap-1 px-1.5 py-1 rounded border border-slate-700 bg-slate-900 text-[10px] font-mono text-cyan-300 hover:border-cyan-500"
                      >
                        <SlidersHorizontal className="w-2.5 h-2.5" />
                        <span>
                          {activeSession.reasoningEffort[0].toUpperCase()}
                          {activeSession.promptQueue.length > 0 ? `·Q${activeSession.promptQueue.length}` : ''}
                        </span>
                      </button>
                    </div>
                  </div>
                  {/* Secondary Mobile Runway & Quick Tools Row */}
                  <div className="flex items-center justify-between gap-1.5 overflow-x-auto">
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          const next = !activeSession.autoAccept;
                          await bridge.updateSession(activeSession.id, { autoAccept: next });
                          setMobileNotice(
                            next
                              ? 'Auto-Accept ВКЛ (правила deny всё равно блокируют).'
                              : 'Auto-Accept ВЫКЛ (HITL-подтверждение активно).',
                          );
                        }}
                        className={`px-2 py-0.5 rounded border text-[10px] font-mono inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                          activeSession.autoAccept
                            ? 'bg-emerald-950/70 border-emerald-500/80 text-emerald-200'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        <ShieldCheck className="w-2.5 h-2.5 shrink-0" />
                        <span>Auto: {activeSession.autoAccept ? 'ВКЛ' : 'ВЫКЛ'}</span>
                      </button>
                      {activeAccount && (
                        <button
                          type="button"
                          onClick={() => setTab('approvals')}
                          title={`Аккаунт ${activeAccount.label} — открыть OmniSwitch`}
                          className="px-2 py-0.5 rounded border border-slate-800 bg-slate-900 text-[10px] font-mono text-cyan-300 hover:border-cyan-500 tabular-nums"
                        >
                          5ч: {activeAccount.quota5hPct}%
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await bridge.compactContext(activeSession.id);
                          setMobileNotice(
                            r.compactedCount > 0
                              ? `Сжат контекст: ${r.compactedCount} сообщ.`
                              : 'История компактна.',
                          );
                        }}
                        className="px-1.5 py-0.5 rounded border border-slate-800 bg-slate-900 text-[10px] font-mono text-slate-300 hover:border-blue-500"
                      >
                        /compact
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPowerToolsTab('templates');
                          setShowPowerTools(true);
                        }}
                        className="px-1.5 py-0.5 rounded border border-cyan-700/70 bg-cyan-950/50 text-[10px] font-medium text-cyan-200 hover:border-cyan-400 inline-flex items-center gap-1"
                        title="Шаблоны, поиск по всем сессиям, закладки и лимиты"
                      >
                        <Sparkles className="w-2.5 h-2.5" />
                        <span>Инстр.+</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const cp = await bridge.createCheckpoint(activeSession.id, 'Снимок с Mobile');
                          setMobileNotice(`Чекпоинт ${cp.merkleHash.slice(0, 8)} сохранён.`);
                        }}
                        className="px-1.5 py-0.5 rounded border border-slate-800 bg-slate-900 text-[10px] font-mono text-slate-300 hover:border-indigo-500"
                      >
                        +Снимок
                      </button>
                    </div>
                  </div>
                  {chatSearchOpen && (
                    <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-slate-900 border border-slate-700">
                      <Search className="w-3 h-3 text-slate-400 shrink-0" />
                      <input
                        type="text"
                        value={chatSearchQuery}
                        onChange={(e) => setChatSearchQuery(e.target.value)}
                        placeholder="Фильтр по сообщениям и инструментам..."
                        className="flex-1 min-w-0 bg-transparent text-[11px] text-white placeholder:text-slate-500 focus:outline-none"
                      />
                      {chatSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setChatSearchQuery('')}
                          aria-label="Очистить фильтр"
                          className="text-slate-400 hover:text-white"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}
                  {mobileNotice && (
                    <div className="text-[10px] font-mono text-emerald-300 flex items-center justify-between">
                      <span className="truncate">{mobileNotice}</span>
                      <button type="button" onClick={() => setMobileNotice(null)} className="text-slate-500">×</button>
                    </div>
                  )}
                </div>
              )}

              {/* Lock-Screen-Style Unblock Banner for HITL Approvals / Pending Diffs */}
              {(pendingApprovals.length > 0 || activeDiffStats.pending > 0) && (
                <div className="shrink-0 px-3 py-2 bg-amber-950/50 border-b border-amber-700/70 space-y-1.5">
                  {pendingApprovals.length > 0 && (
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5 text-[11px] text-amber-200">
                        <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                        <span className="truncate font-mono">{pendingApprovals[0].commandOrAction}</span>
                      </div>
                      <div className="shrink-0 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void bridge.decideHitl(pendingApprovals[0].id, 'approved')}
                          className="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-semibold"
                        >
                          OK
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleApproveHitlWithAllowRule(
                              pendingApprovals[0].id,
                              pendingApprovals[0].commandOrAction,
                            )
                          }
                          className="px-2 py-1 rounded bg-blue-600 text-white text-[10px] font-semibold whitespace-nowrap"
                        >
                          Правило Allow
                        </button>
                        <button
                          type="button"
                          onClick={() => void bridge.decideHitl(pendingApprovals[0].id, 'rejected')}
                          className="px-2 py-1 rounded bg-red-600 text-white text-[10px] font-semibold"
                        >
                          Нет
                        </button>
                      </div>
                    </div>
                  )}
                  {activeDiffStats.pending > 0 && (
                    <button
                      type="button"
                      onClick={() => setTab('approvals')}
                      className="w-full flex items-center justify-between text-[11px] font-mono text-cyan-200 hover:text-white"
                    >
                      <span>
                        Ожидает проверки diff: {activeDiffStats.pending} (+{activeDiffStats.added}/-{activeDiffStats.removed})
                      </span>
                      <span className="underline">Открыть →</span>
                    </button>
                  )}
                </div>
              )}

              {/* Messages Stream */}
              <div className="flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-2.5">
                {bridge.pairingNotice && (
                  <div className="p-2.5 rounded-lg bg-emerald-950/50 border border-emerald-800/70 text-xs text-emerald-200">
                    {bridge.pairingNotice}
                  </div>
                )}

                {(() => {
                  const q = chatSearchQuery.trim().toLowerCase();
                  const visibleMessages = (activeSession?.messages ?? []).filter((m) => {
                    if (!q) return true;
                    return (
                      m.content.toLowerCase().includes(q) ||
                      (m.toolName ?? '').toLowerCase().includes(q) ||
                      m.coder.toLowerCase().includes(q)
                    );
                  });
                  if (q && visibleMessages.length === 0) {
                    return (
                      <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-400">
                        По запросу «{chatSearchQuery.trim()}» ничего не найдено.
                      </div>
                    );
                  }
                  return visibleMessages.map((m, idx) => {
                    const isUser = m.role === 'user';
                    const isTool = m.role === 'tool';
                    const isSystem = m.role === 'system';
                    const isAgent = m.role === 'agent';
                    const isLastAgent = !q && isAgent && idx === (visibleMessages.length - 1);
                    const followUps = isLastAgent ? buildMobileFollowUpChips(m.content, m.coder) : [];
                    return (
                    <div
                      key={m.id}
                      className={`rounded-xl px-3 py-2.5 text-xs leading-relaxed ${
                        isUser
                          ? `ml-6 ${accentBg} text-white`
                          : isTool
                            ? 'bg-slate-900/90 border border-slate-800 font-mono text-[11px] text-cyan-300'
                            : isSystem
                              ? 'bg-slate-900/50 border border-slate-800/80 text-slate-400'
                              : `mr-2 bg-[#111827] border ${accentBorder} text-slate-100`
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1 text-[10px] opacity-80 font-mono">
                        <span>
                          {isUser
                            ? m.deviceName || 'Вы (Mobile)'
                            : isTool
                              ? `tool · ${m.toolName || 'engine'}`
                              : isSystem
                                ? `session · ${m.coder}`
                                : `${m.coder} · ${m.toolName || 'agent'}`}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {isAgent && (
                            <>
                              {tts.supported && (
                                <button
                                  type="button"
                                  aria-label={tts.speakingId === m.id ? 'Остановить озвучку' : 'Озвучить ответ'}
                                  onClick={() => tts.speak(m.id, m.content)}
                                  className={`${tts.speakingId === m.id ? 'text-amber-400' : 'text-slate-400 hover:text-white'}`}
                                >
                                  {tts.speakingId === m.id ? <Square className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
                                </button>
                              )}
                              <button
                                type="button"
                                aria-label="В закладки"
                                title="Сохранить в закладки"
                                onClick={() => void handleBookmarkMessage(m.id)}
                                className="text-slate-400 hover:text-amber-400"
                              >
                                <Bookmark className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                aria-label="Извлечь в план TODO"
                                title="Извлечь задачи в план"
                                onClick={() => void handleExtractTodosFromMessage(m.id)}
                                className="text-slate-400 hover:text-cyan-400"
                              >
                                <ListChecks className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                aria-label="Копировать ответ"
                                onClick={() => copyText(m.id, m.content)}
                                className="text-slate-400 hover:text-white"
                              >
                                {copiedId === m.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                              </button>
                            </>
                          )}
                          <span>
                            {m.durationMs ? `${m.durationMs} мс` : new Date(m.ts).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      </div>
                      {m.toolCalls && m.toolCalls.length > 0 && (
                        <div className="mb-1.5 space-y-1">
                          {m.toolCalls.map((tc) => {
                            const isExp = Boolean(expandedToolIds[tc.id]);
                            return (
                              <div key={tc.id} className="rounded border border-slate-800 bg-slate-950/80 text-[10px] font-mono">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedToolIds((prev) => ({ ...prev, [tc.id]: !prev[tc.id] }))
                                  }
                                  className="w-full px-2 py-1 flex items-center justify-between gap-1 text-left"
                                >
                                  <span className="truncate text-cyan-300">
                                    {isExp ? '▾' : '▸'} {tc.tool}
                                  </span>
                                  <span className="shrink-0 text-slate-400 tabular-nums">
                                    {tc.status} · {tc.durationMs} мс
                                  </span>
                                </button>
                                {isExp && (
                                  <pre className="px-2 py-1.5 border-t border-slate-800 whitespace-pre-wrap break-words text-[10px] text-slate-300 max-h-28 overflow-y-auto">
                                    {tc.output}
                                  </pre>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {isUser ? (
                        editingMessageId === m.id ? (
                          <div className="space-y-2">
                            <textarea
                              rows={2}
                              value={editingMessageText}
                              onChange={(e) => setEditingMessageText(e.target.value)}
                              aria-label="Редактирование промпта"
                              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950/90 border border-white/30 text-xs text-white focus:outline-none"
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMessageId(null);
                                  setEditingMessageText('');
                                }}
                                className="px-2 py-1 rounded bg-black/30 text-[10px] text-white/80 hover:text-white"
                              >
                                Отмена
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveEditAndResend(m.id)}
                                className="px-2.5 py-1 rounded bg-white text-slate-900 text-[10px] font-semibold"
                              >
                                Отправить заново
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <pre className="whitespace-pre-wrap break-words font-sans text-xs">{m.content}</pre>
                            {activeSession && (
                              <div className="mt-1.5 pt-1 border-t border-white/15 flex flex-wrap items-center gap-1.5 text-[10px] text-white/85">
                                <button
                                  type="button"
                                  onClick={() => void handleSendPrompt(m.content)}
                                  className="px-1.5 py-0.5 rounded bg-black/20 hover:bg-black/35 inline-flex items-center gap-1"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" />
                                  Повторить
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMessageId(m.id);
                                    setEditingMessageText(m.content);
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-black/20 hover:bg-black/35 inline-flex items-center gap-1"
                                >
                                  <Pencil className="w-2.5 h-2.5" />
                                  Изменить
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const forked = await bridge.forkAtMessage(activeSession.id, m.id);
                                    setActiveSessionId(forked.id);
                                    setMobileNotice(`Создана ветка «${forked.title}».`);
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-black/20 hover:bg-black/35 inline-flex items-center gap-1"
                                >
                                  <GitFork className="w-2.5 h-2.5" />
                                  Ветка
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await bridge.revertToMessage(activeSession.id, m.id, false);
                                    setMobileNotice('Откат к выбранному шагу выполнен.');
                                  }}
                                  className="px-1.5 py-0.5 rounded bg-black/20 hover:bg-black/35 inline-flex items-center gap-1"
                                >
                                  <Undo2 className="w-2.5 h-2.5" />
                                  Откат
                                </button>
                              </div>
                            )}
                          </>
                        )
                      ) : (
                        (() => {
                          const parsed = extractThinkingBlock(m.content);
                          return (
                            <>
                              {parsed.thinking && (
                                <details className="mb-2 rounded-lg border border-indigo-800/60 bg-indigo-950/30 text-[11px]">
                                  <summary className="px-2.5 py-1.5 cursor-pointer select-none inline-flex items-center gap-1.5 text-indigo-300 font-medium">
                                    <Brain className="w-3 h-3 shrink-0" />
                                    <span>Ход рассуждений (Thinking)</span>
                                  </summary>
                                  <pre className="px-2.5 pb-2 pt-1 border-t border-indigo-900/60 whitespace-pre-wrap break-words font-mono text-[10px] text-slate-300 max-h-40 overflow-y-auto">
                                    {parsed.thinking}
                                  </pre>
                                </details>
                              )}
                              <AgentMarkdown
                                content={parsed.answer || m.content}
                                mono={isTool}
                                onOpenFileRef={(filePath, line) => {
                                  setFileJumpTarget({ path: filePath, line });
                                  setTab('files');
                                }}
                              />
                            </>
                          );
                        })()
                      )}
                      {m.proofBlake3 && (
                        <div className="mt-1.5 pt-1 border-t border-slate-800/80 text-[10px] font-mono text-slate-400">
                          BLAKE3: {m.proofBlake3}
                        </div>
                      )}
                      {followUps.length > 0 && (
                        <div className="mt-2 pt-1.5 border-t border-slate-800/70 flex flex-wrap gap-1.5">
                          {followUps.map((chip) => (
                            <button
                              key={chip.label}
                              type="button"
                              onClick={() => void handleSendPrompt(chip.prompt)}
                              className="px-2 py-1 rounded-md bg-slate-900 border border-slate-700 text-[10px] font-medium text-cyan-300 hover:border-cyan-500 hover:text-white"
                            >
                              {chip.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                  });
                })()}

                {activeSession?.status === 'running' && (
                  <div
                    data-testid="mobile-live-steps"
                    className="rounded-xl px-3 py-2.5 bg-slate-900/95 border border-cyan-700/60 font-mono text-[11px] space-y-1.5"
                  >
                    <div className="flex items-center gap-2 text-[10px] text-cyan-300">
                      <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse shrink-0" />
                      <span>
                        {activeLiveSteps.length > 0
                          ? `Агент работает · выполнено шагов: ${activeLiveSteps.length}`
                          : 'Агент анализирует задачу…'}
                      </span>
                    </div>
                    {activeLiveSteps.map((step) => (
                      <div
                        key={step.id}
                        className="px-2 py-1 rounded bg-slate-950/90 border border-slate-800 flex items-center justify-between gap-2 text-[10px]"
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
                          {step.durationMs} мс
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {activeSession &&
                  !chatSearchQuery.trim() &&
                  activeSession.diffProposals
                    .filter((d) => d.status === 'pending')
                    .slice(0, 2)
                    .map((prop) => (
                      <div
                        key={prop.id}
                        className="rounded-xl p-2.5 bg-[#101827] border border-amber-700/60 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-amber-200 truncate">{prop.title}</div>
                            <div className="text-[10px] font-mono text-slate-400 truncate">
                              {prop.filePath} · +{prop.addedLines}/-{prop.removedLines}
                            </div>
                          </div>
                          <div className="shrink-0 flex items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                await bridge.resolveDiff(activeSession.id, prop.id, 'apply');
                                setMobileNotice(`Патч применён к ${prop.filePath}`);
                              }}
                              className="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-semibold"
                            >
                              Применить
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await bridge.resolveDiff(activeSession.id, prop.id, 'reject');
                                setMobileNotice('Патч отклонён.');
                              }}
                              className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-slate-200 text-[10px]"
                            >
                              Нет
                            </button>
                          </div>
                        </div>
                        <MobileDiffViewer
                          filePath={prop.filePath}
                          unifiedDiff={prop.unifiedDiff}
                          defaultExpanded={false}
                        />
                      </div>
                    ))}

                {activeStreamingChunk && (
                  <div className="rounded-xl px-3 py-2.5 bg-slate-900 border border-emerald-700/60 font-mono text-[11px] text-emerald-300">
                    <div className="text-[10px] text-emerald-400 mb-1">stream · внешний host-демон</div>
                    <pre className="whitespace-pre-wrap break-words">{activeStreamingChunk}</pre>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Mobile @file Context Strip & Searchable Picker */}
              {activeSession && (
                <div className="shrink-0 px-3 py-1.5 border-t border-slate-800/80 bg-[#0A0F19] space-y-1.5">
                  <div className="flex items-center gap-1.5 overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => setMobileFilePickerOpen((v) => !v)}
                      className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-slate-900 text-[11px] font-mono text-blue-300 hover:border-blue-500"
                    >
                      <AtSign className="w-3 h-3" />
                      файл
                    </button>
                    {activeSession.contextFiles.map((cf) => (
                      <span
                        key={cf.path}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-blue-800/80 bg-blue-950/50 text-[10px] font-mono text-blue-200"
                      >
                        <span className="max-w-[130px] truncate">@{cf.path}</span>
                        <button
                          type="button"
                          aria-label={`Убрать ${cf.path}`}
                          onClick={() => void bridge.detachFile(activeSession.id, cf.path)}
                          className="text-slate-400 hover:text-red-400"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </span>
                    ))}
                  </div>

                  {mobileFilePickerOpen && (
                    <div className="p-2 rounded-lg bg-slate-950 border border-slate-700 space-y-1.5">
                      <div className="flex items-center gap-1.5">
                        <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <input
                          type="text"
                          value={mobileFileQuery}
                          onChange={(e) => setMobileFileQuery(e.target.value)}
                          placeholder="Поиск файла репозитория..."
                          className="flex-1 min-w-0 bg-transparent text-xs text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setMobileFilePickerOpen(false)}
                          className="text-slate-400 hover:text-white"
                          aria-label="Закрыть выбор файла"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="max-h-28 overflow-y-auto divide-y divide-slate-800/80 font-mono text-[11px]">
                        {mobileFileBusy ? (
                          <div className="py-1.5 text-slate-500">Поиск файлов…</div>
                        ) : mobileFileResults.length === 0 ? (
                          <div className="py-1.5 text-slate-500">Файлы не найдены.</div>
                        ) : (
                          mobileFileResults.map((f) => (
                            <button
                              key={f.path}
                              type="button"
                              onClick={async () => {
                                try {
                                  await bridge.attachFile(activeSession.id, f.path);
                                  setMobileFilePickerOpen(false);
                                  setMobileNotice(`Прикреплён @${f.path}.`);
                                } catch (err) {
                                  setMobileNotice(`Ошибка файла: ${(err as Error).message}`);
                                }
                              }}
                              className="w-full py-1 px-1 flex items-center justify-between gap-2 text-left text-slate-200 hover:bg-slate-900"
                            >
                              <span className="truncate">{f.path}</span>
                              <span className="text-[10px] text-slate-500 shrink-0 tabular-nums">{f.bytes} Б</span>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Quick Slash Chips + Synced Saved Macros */}
              <div className="shrink-0 px-3 py-1.5 border-t border-slate-800/80 bg-[#0C111B] flex items-center gap-1.5 overflow-x-auto">
                {quickChips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => void handleSendPrompt(chip.prompt)}
                    className="shrink-0 px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-[11px] font-mono text-slate-300 hover:border-blue-500 hover:text-white"
                  >
                    {chip.label}
                  </button>
                ))}
                {bridge.savedMacros.map((mac) => (
                  <button
                    key={mac.id}
                    type="button"
                    onClick={() => void handleSendPrompt(mac.command)}
                    className="shrink-0 px-2.5 py-1 rounded-md bg-indigo-950/60 border border-indigo-800/80 text-[11px] font-mono text-indigo-300 hover:border-indigo-400 hover:text-white"
                  >
                    {mac.command}
                  </button>
                ))}
              </div>

              {voice.voiceError && (
                <div className="shrink-0 px-3 py-1 bg-amber-950/60 border-t border-amber-800/70 text-[10px] text-amber-200 flex items-center justify-between">
                  <span>{voice.voiceError}</span>
                  <button type="button" onClick={() => voice.setVoiceError(null)}>×</button>
                </div>
              )}

              {/* Auto-drain Prompt Queue Strip */}
              {activeSession && activeSession.promptQueue.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowSettingsDrawer(true)}
                  className="shrink-0 w-full px-3 py-1.5 border-t border-cyan-800/70 bg-cyan-950/40 text-[10px] font-mono text-cyan-200 flex items-center justify-between gap-2 hover:bg-cyan-950/60"
                >
                  <span className="truncate">
                    В очереди: {activeSession.promptQueue.length} · авто-запуск после ответа
                  </span>
                  <span className="shrink-0 underline">Открыть</span>
                </button>
              )}

              {/* Mobile Slash Autocomplete Strip */}
              {mobileSlashSuggestions.length > 0 && (
                <div className="shrink-0 px-2.5 py-1.5 border-t border-slate-800 bg-[#0B0F1A] flex flex-col gap-1 max-h-40 overflow-y-auto">
                  {mobileSlashSuggestions.map((spec) => (
                    <button
                      key={spec.cmd}
                      type="button"
                      onClick={() => {
                        if (spec.template.endsWith(' ')) {
                          setPromptInput(spec.template);
                          voiceBaseRef.current = spec.template;
                        } else {
                          setPromptInput('');
                          voiceBaseRef.current = '';
                          void handleSendPrompt(spec.template);
                        }
                      }}
                      className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-left active:scale-[0.99]"
                    >
                      <span className="font-mono text-xs text-cyan-300 font-semibold shrink-0">{spec.label}</span>
                      <span className="text-[11px] text-slate-400 truncate">{spec.description}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Direct !shell Mode Indicator (OpenCode Parity) */}
              {isShellMode && (
                <div className="shrink-0 px-3 py-1.5 border-t border-emerald-800/80 bg-emerald-950/50 text-[11px] font-mono text-emerald-200 flex items-center justify-between gap-2">
                  <span className="truncate">!shell режим · DCG-песочница + матрица разрешений</span>
                  <span className="text-[10px] text-emerald-400 shrink-0">Bash</span>
                </div>
              )}

              {/* Sticky Composer with Voice Dictation & Smart Queue */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendPrompt();
                }}
                className="shrink-0 p-2.5 border-t border-slate-800 bg-[#0E131F] flex items-center gap-1.5"
              >
                <button
                  type="button"
                  onClick={handleToggleVoice}
                  aria-label={voice.listening ? 'Остановить голосовой ввод' : 'Голосовой ввод задачи'}
                  className={`shrink-0 p-2.5 rounded-lg border transition-colors ${
                    voice.listening
                      ? 'bg-red-600 border-red-500 text-white animate-pulse'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white hover:border-cyan-500'
                  }`}
                >
                  {voice.listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
                <input
                  type="text"
                  value={promptInput}
                  onChange={(e) => {
                    setPromptInput(e.target.value);
                    voiceBaseRef.current = e.target.value;
                  }}
                  placeholder={
                    voice.listening
                      ? `Слушаю (${voice.voiceLang})...`
                      : isOpenCode
                        ? 'Команда (/rg, /fd, !cmd) или задача...'
                        : 'Поставить задачу агенту или /dag...'
                  }
                  className="flex-1 min-w-0 px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
                {(sending || activeSession?.status === 'running') && activeSession && promptInput.trim() && (
                  <button
                    type="button"
                    onClick={async () => {
                      const queuedText = promptInput.trim();
                      setPromptInput('');
                      voiceBaseRef.current = '';
                      await bridge.enqueuePrompt(activeSession.id, queuedText);
                      setMobileNotice('Задача добавлена в очередь (авто-запуск).');
                    }}
                    aria-label="Добавить задачу в очередь"
                    title="Добавить в очередь"
                    className="shrink-0 p-2.5 rounded-lg border border-cyan-600 bg-cyan-950/70 text-cyan-200 hover:bg-cyan-900 transition-colors"
                  >
                    <ListPlus className="w-4 h-4" />
                  </button>
                )}
                {(sending || activeSession?.status === 'running') && activeSession && (
                  <button
                    type="button"
                    onClick={async () => {
                      await bridge.stopSession(activeSession.id);
                      setSending(false);
                      setMobileNotice('Выполнение остановлено.');
                    }}
                    aria-label="Остановить агента"
                    className="shrink-0 p-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="submit"
                  disabled={sending || !promptInput.trim()}
                  aria-label="Отправить агенту"
                  className={`shrink-0 p-2.5 rounded-lg text-white transition-colors disabled:opacity-40 ${accentBg} ${accentBgHover}`}
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}

          {/* TAB 2: FILES, GIT STATUS, COLORED DIFF & RG SEARCH */}
          {tab === 'files' && (
            <MobileWorkspaceSheet
              activeSessionId={activeSession?.id}
              attachedPaths={activeSession?.contextFiles.map((f) => f.path) ?? []}
              accentBg={accentBg}
              accentText={accentText}
              initialTarget={fileJumpTarget}
              onTargetConsumed={() => setFileJumpTarget(null)}
              onAttachFile={async (relPath) => {
                if (!activeSession) return;
                await bridge.attachFile(activeSession.id, relPath);
              }}
              onAskAboutFile={(relPath) => {
                setTab('agents');
                setPromptInput(`Объясни ключевую логику в @${relPath} и проверь потенциальные ошибки`);
              }}
              onReviewFile={(relPath) => {
                setTab('agents');
                void handleSendPrompt(`/diff ${relPath}`);
              }}
            />
          )}

          {/* TAB 3: DAG, BROADCAST & SWARM FLEET */}
          {tab === 'dag' && (
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
              <div className="p-3.5 rounded-xl bg-[#111827] border border-slate-800 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Workflow className={`w-4 h-4 ${accentText}`} />
                  <span>Авто-Оркестратор, Рассылка и Рой</span>
                </div>
                <textarea
                  rows={3}
                  value={dagGoal}
                  onChange={(e) => setDagGoal(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-blue-500"
                  placeholder="Опишите инженерную цель..."
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={dagBusy}
                    onClick={() => void handleRunDagFromMobile()}
                    className={`py-2.5 px-3 rounded-lg text-xs font-medium text-white ${accentBg} ${accentBgHover} disabled:opacity-50`}
                  >
                    {dagBusy ? 'Выполняю...' : '5-фазный DAG'}
                  </button>
                  <button
                    type="button"
                    disabled={dagBusy}
                    onClick={() => void handleSpawnSwarmWorker()}
                    className="py-2.5 px-3 rounded-lg text-xs font-medium bg-slate-800 border border-slate-700 text-slate-100 hover:bg-slate-700 disabled:opacity-50"
                  >
                    + Воркер во Флот
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={dagBusy || !activeSession}
                    onClick={() => void handleSpawnMobileSubagentSwarm()}
                    className="py-2 px-3 rounded-lg text-xs font-medium bg-cyan-950/70 border border-cyan-700/80 text-cyan-200 hover:bg-cyan-900/60 disabled:opacity-50"
                  >
                    Рой субагентов (4)
                  </button>
                  <button
                    type="button"
                    disabled={dagBusy || bridge.sessions.length === 0}
                    onClick={() => void handleBroadcastAll()}
                    className="py-2 px-3 rounded-lg text-xs font-medium bg-indigo-950/60 border border-indigo-700/80 text-indigo-200 hover:bg-indigo-900/60 disabled:opacity-50"
                  >
                    Всем сессиям ({bridge.sessions.length})
                  </button>
                </div>
                {dagFeedback && (
                  <div className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-800/60 rounded-lg px-2.5 py-2">
                    {dagFeedback}
                  </div>
                )}
                {activeSession && bridge.sessions.length > 1 && (
                  <div className="pt-2 border-t border-slate-800 flex items-center gap-1.5">
                    <select
                      aria-label="Целевая сессия для P2P handoff"
                      value={handoffTargetId || bridge.sessions.find((s) => s.id !== activeSession.id && !s.archived)?.id || ''}
                      onChange={(e) => setHandoffTargetId(e.target.value)}
                      className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-slate-200 truncate"
                    >
                      {bridge.sessions
                        .filter((s) => s.id !== activeSession.id && !s.archived)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.coder}: {s.title.slice(0, 32)}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      disabled={dagBusy || !dagGoal.trim()}
                      onClick={async () => {
                        const targetId =
                          handoffTargetId || bridge.sessions.find((s) => s.id !== activeSession.id && !s.archived)?.id;
                        if (!targetId) return;
                        setDagBusy(true);
                        setDagFeedback(null);
                        try {
                          const res = await bridge.sendP2PHandoff({
                            fromSessionId: activeSession.id,
                            toSessionId: targetId,
                            prompt: dagGoal.trim(),
                            autoExecute: true,
                          });
                          if (res.message.loopBlocked) {
                            setDagFeedback(`Loop Guard остановил handoff (hop ${res.message.hopIndex}/${res.message.maxHops}).`);
                          } else {
                            setDagFeedback(`P2P Handoff выполнен (hop ${res.message.hopIndex}/${res.message.maxHops}).`);
                          }
                        } catch (err) {
                          setDagFeedback(`Ошибка handoff: ${(err as Error).message}`);
                        } finally {
                          setDagBusy(false);
                        }
                      }}
                      className="shrink-0 px-2.5 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-[11px] font-medium text-white disabled:opacity-50 whitespace-nowrap"
                    >
                      P2P Handoff
                    </button>
                  </div>
                )}
              </div>

              {/* Synced Session Plan, Diffs & Checkpoints (Rewind) */}
              {activeSession && (
                <div className="p-3.5 rounded-xl bg-[#111827] border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-white">
                    <span>План и Чекпоинты ({activeSession.executionMode.toUpperCase()})</span>
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                      {activeSession.todos.filter((t) => t.status === 'done').length}/{activeSession.todos.length} шагов · {activeSession.checkpoints.length} снимк.
                    </span>
                  </div>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const title = newTodoDraft.trim();
                      if (!title) return;
                      void bridge.manageTodo(activeSession.id, { action: 'add', title });
                      setNewTodoDraft('');
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      value={newTodoDraft}
                      onChange={(e) => setNewTodoDraft(e.target.value)}
                      placeholder="Добавить шаг в план..."
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                    <button
                      type="submit"
                      disabled={!newTodoDraft.trim()}
                      className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium text-white ${accentBg} disabled:opacity-40`}
                    >
                      +
                    </button>
                  </form>
                  {activeSession.todos.length > 0 && (
                    <div className="space-y-1">
                      {activeSession.todos.slice(0, 8).map((t) => (
                        <div key={t.id} className="px-2.5 py-1.5 rounded bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => void bridge.manageTodo(activeSession.id, { action: 'toggle', todoId: t.id })}
                            className={`text-left truncate flex-1 ${t.status === 'done' ? 'line-through text-slate-500' : 'text-slate-200'}`}
                          >
                            {t.status === 'done' ? '✓ ' : '○ '}
                            {t.title}
                          </button>
                          {t.status !== 'done' && (
                            <button
                              type="button"
                              onClick={() => void bridge.manageTodo(activeSession.id, { action: 'run', todoId: t.id })}
                              className="px-2 py-0.5 rounded bg-blue-600 text-white text-[10px] shrink-0"
                            >
                              ▶
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  {activeSession.diffProposals.filter((d) => d.status === 'pending').length > 0 && (
                    <div className="space-y-2 pt-1 border-t border-slate-800">
                      <div className="text-[11px] font-mono text-amber-300">
                        Ожидают проверки Diff-патчи:
                      </div>
                      {activeSession.diffProposals
                        .filter((d) => d.status === 'pending')
                        .slice(0, 3)
                        .map((dp) => (
                          <MobileDiffViewer
                            key={dp.id}
                            filePath={dp.filePath}
                            title={dp.title}
                            unifiedDiff={dp.unifiedDiff}
                            addedLines={dp.addedLines}
                            removedLines={dp.removedLines}
                            status={dp.status}
                            onApply={() => void bridge.resolveDiff(activeSession.id, dp.id, 'apply')}
                            onReject={() => void bridge.resolveDiff(activeSession.id, dp.id, 'reject')}
                          />
                        ))}
                    </div>
                  )}
                  <div className="space-y-1.5 pt-1 border-t border-slate-800">
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const label = checkpointLabelDraft.trim() || `Снимок ${new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
                        void bridge.createCheckpoint(activeSession.id, label);
                        setCheckpointLabelDraft('');
                        setMobileNotice(`Создан чекпоинт «${label}».`);
                      }}
                      className="flex gap-1.5"
                    >
                      <input
                        type="text"
                        value={checkpointLabelDraft}
                        onChange={(e) => setCheckpointLabelDraft(e.target.value)}
                        placeholder="Метка чекпоинта..."
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-white focus:outline-none focus:border-indigo-500"
                      />
                      <button
                        type="submit"
                        className="shrink-0 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-medium"
                      >
                        + Снимок
                      </button>
                    </form>
                    {activeSession.checkpoints.length > 0 && (
                      <div className="space-y-1">
                        {activeSession.checkpoints.slice(0, 4).map((cp) => (
                          <div key={cp.id} className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                            <span className="truncate">{cp.label}</span>
                            <button
                              type="button"
                              onClick={() => void bridge.rewindCheckpoint(activeSession.id, cp.id)}
                              className="px-2 py-0.5 rounded border border-slate-700 text-amber-300 text-[10px] shrink-0"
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

              <div className="p-3.5 rounded-xl bg-[#111827] border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">
                    Активные воркеры флота ({appState?.workers.length ?? 0})
                  </span>
                  <span className="text-[11px] font-mono text-slate-400">
                    Навыков: {appState?.skills.length ?? 50}
                  </span>
                </div>
                <div className="space-y-2">
                  {(appState?.workers ?? []).slice(0, 6).map((w) => (
                    <div
                      key={w.id}
                      className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-white truncate">{w.title}</span>
                        <span className="text-[10px] font-mono text-emerald-400 shrink-0">{w.status}</span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                        <span>{w.coder} · {w.phase}</span>
                        <span>Экономия {w.tokensSavedPct}%</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Swarm Mode (4 topologies) & Live QA-рой (promptfoo + tsc) */}
              <MobileSwarmQaCard
                activeSessionId={activeSession?.id}
                accentBg={accentBg}
                onNotify={(msg) => setDagFeedback(msg)}
                onSessionsChanged={async () => {
                  await bridge.refreshStatus();
                }}
              />

              {/* Background Watchers (Cron/Guard parity with Desktop) */}
              <div className="dark p-3.5 rounded-xl bg-[#111827] border border-slate-800">
                <AgentWatchersPanel
                  sessions={bridge.sessions}
                  activeSessionId={activeSession?.id}
                  onNotify={(msg) => setDagFeedback(msg)}
                  onSessionUpdated={async () => {
                    await bridge.refreshStatus();
                  }}
                />
              </div>
            </div>
          )}

          {/* TAB 4: DCG-GUARDED MOBILE PTY TERMINAL + ONE-HANDED KEYBAR */}
          {tab === 'terminal' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <div className="shrink-0 p-2 border-b border-slate-800 bg-[#0C111B] flex items-center gap-1.5 overflow-x-auto">
                {[
                  'rg blake3Hex',
                  'fd remote',
                  'gitleaks src',
                  'node -v',
                  'ls -la',
                  'rm -rf /',
                ].map((cmd) => (
                  <button
                    key={cmd}
                    type="button"
                    onClick={() => {
                      setPtyCmd(cmd);
                      void handleExecPty(cmd);
                    }}
                    className={`shrink-0 px-2.5 py-1.5 rounded-md text-[11px] font-mono border ${
                      cmd.startsWith('rm ')
                        ? 'bg-red-950/40 border-red-800/70 text-red-300'
                        : 'bg-slate-900 border-slate-800 text-slate-200 hover:border-blue-500'
                    }`}
                  >
                    $ {cmd}
                  </button>
                ))}
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5 font-mono text-xs bg-[#06080D]">
                {bridge.ptyLog.length === 0 ? (
                  <div className="text-slate-500 text-xs py-6 text-center">
                    DCG-терминал готов. Используйте быстрые команды или панель клавиш ниже — выполнение идёт через WebSocket /ws/remote.
                  </div>
                ) : (
                  bridge.ptyLog.map((entry) => (
                    <div
                      key={entry.id}
                      className={`p-2.5 rounded-lg border ${
                        entry.allowed
                          ? 'bg-slate-950 border-slate-800 text-slate-200'
                          : 'bg-red-950/30 border-red-800/70 text-red-200'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                        <span className="text-emerald-400">$ {entry.command}</span>
                        <span>
                          {entry.allowed ? `exit ${entry.exitCode ?? 0} · ${entry.durationMs ?? 0} мс` : entry.verdict}
                        </span>
                      </div>
                      {!entry.allowed ? (
                        <div className="text-[11px] text-red-300">{entry.reason}</div>
                      ) : (
                        <>
                          {entry.stdout && (
                            <pre className="whitespace-pre-wrap break-all text-[11px] text-slate-200">
                              {entry.stdout}
                            </pre>
                          )}
                          {entry.stderr && (
                            <pre className="whitespace-pre-wrap break-all text-[11px] text-amber-300 mt-1">
                              {entry.stderr}
                            </pre>
                          )}
                        </>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Mobile Terminal Accessory Keybar (OpenCode Mobile / VibeTunnel pattern) */}
              <div className="shrink-0 px-2 py-1.5 border-t border-slate-800 bg-[#0B101A] flex items-center gap-1 overflow-x-auto">
                {MOBILE_TERMINAL_KEYBAR.map((key) => (
                  <button
                    key={key.id}
                    type="button"
                    onClick={() => handleTerminalKey(key)}
                    className={`shrink-0 px-2 py-1.5 rounded font-mono text-[11px] border ${
                      key.action === 'interrupt'
                        ? 'bg-red-950/50 border-red-800/80 text-red-300'
                        : key.action === 'run'
                          ? 'bg-emerald-950/40 border-emerald-800/70 text-emerald-300'
                          : 'bg-slate-900 border-slate-700 text-slate-200'
                    }`}
                  >
                    {key.label}
                  </button>
                ))}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleExecPty();
                }}
                className="shrink-0 p-2.5 border-t border-slate-800 bg-[#0E131F] flex items-center gap-2"
              >
                <input
                  type="text"
                  value={ptyCmd}
                  onChange={(e) => setPtyCmd(e.target.value)}
                  placeholder="rg, fd, gitleaks, bat, git status..."
                  className="flex-1 min-w-0 px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-xs text-white focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={ptyBusy}
                  className="shrink-0 px-3.5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-xs font-medium text-white disabled:opacity-50"
                >
                  Run
                </button>
              </form>
            </div>
          )}

          {/* TAB 5: LIVE HITL APPROVALS + COLORED PENDING DIFFS + ACCOUNT HOT-SWITCH */}
          {tab === 'approvals' && (
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
              {/* HITL Approvals */}
              <div className="p-3.5 rounded-xl bg-[#111827] border border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <ShieldAlert className="w-4 h-4 text-amber-400" />
                    <span>HITL-подтверждения ({pendingApprovals.length})</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">Live WS Sync</span>
                </div>

                {pendingApprovals.length === 0 ? (
                  <div className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 text-xs text-slate-400 flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Опасных действий в очереди нет. Попробуйте «rm -rf /» в PTY для проверки мгновенного HITL-пуша.</span>
                  </div>
                ) : (
                  pendingApprovals.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 rounded-lg bg-amber-950/20 border border-amber-800/60 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-amber-300">
                        <span className="truncate">{item.source}</span>
                        <span>{item.riskLevel}</span>
                      </div>
                      <div className="font-mono text-xs text-white break-all bg-slate-950 px-2.5 py-2 rounded border border-slate-800">
                        {item.commandOrAction}
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => void bridge.decideHitl(item.id, 'approved')}
                          className="py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-[11px] font-medium text-white flex items-center justify-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5 shrink-0" />
                          1 раз
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleApproveHitlWithAllowRule(item.id, item.commandOrAction)}
                          className="py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-[11px] font-medium text-white flex items-center justify-center gap-1"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                          Правило
                        </button>
                        <button
                          type="button"
                          onClick={() => void bridge.decideHitl(item.id, 'rejected')}
                          className="py-2 rounded-lg bg-red-600 hover:bg-red-700 text-[11px] font-medium text-white flex items-center justify-center gap-1"
                        >
                          <X className="w-3.5 h-3.5 shrink-0" />
                          Нет
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {/* Live Session Permission Rules & Auto-Accept (parity with OpenCode/Antigravity) */}
              {activeSession && (
                <div className="p-3.5 rounded-xl bg-[#111827] border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                      <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0" />
                      <span>Правила разрешений</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void bridge.updateSession(activeSession.id, {
                          autoAccept: !activeSession.autoAccept,
                        })
                      }
                      className={`px-2 py-0.5 rounded border text-[10px] font-mono whitespace-nowrap shrink-0 ${
                        activeSession.autoAccept
                          ? 'bg-emerald-600 border-emerald-500 text-white'
                          : 'bg-slate-900 border-slate-700 text-slate-300'
                      }`}
                    >
                      Auto: {activeSession.autoAccept ? 'ВКЛ' : 'ВЫКЛ'}
                    </button>
                  </div>
                  {(() => {
                    const rules: SessionPermissionRule[] =
                      Array.isArray(activeSession.permissionRules) && activeSession.permissionRules.length > 0
                        ? activeSession.permissionRules
                        : createDefaultPermissionRules();
                    const cycleAction = (a: SessionPermissionRule['action']): SessionPermissionRule['action'] =>
                      a === 'allow' ? 'ask' : a === 'ask' ? 'deny' : 'allow';
                    const actionStyle = (a: SessionPermissionRule['action']) =>
                      a === 'allow'
                        ? 'bg-emerald-950/70 border-emerald-700 text-emerald-300'
                        : a === 'deny'
                          ? 'bg-red-950/70 border-red-700 text-red-300'
                          : 'bg-amber-950/70 border-amber-700 text-amber-300';
                    return (
                      <div className="space-y-1.5">
                        {rules.map((r) => (
                          <div
                            key={r.id}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="font-mono text-slate-100 truncate">{r.pattern}</div>
                              {r.description && (
                                <div className="text-[10px] text-slate-400 truncate">{r.description}</div>
                              )}
                            </div>
                            <div className="shrink-0 flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  const next = rules.map((x) =>
                                    x.id === r.id ? { ...x, action: cycleAction(x.action) } : x,
                                  );
                                  void bridge.savePermissionRules(activeSession.id, next);
                                }}
                                className={`px-2 py-0.5 rounded border font-mono text-[10px] uppercase ${actionStyle(r.action)}`}
                              >
                                {r.action}
                              </button>
                              <button
                                type="button"
                                aria-label={`Удалить правило ${r.pattern}`}
                                onClick={() => {
                                  const next = rules.filter((x) => x.id !== r.id);
                                  void bridge.savePermissionRules(activeSession.id, next);
                                }}
                                className="p-1 text-slate-500 hover:text-red-400"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const pat = newPermPattern.trim();
                            if (!pat) return;
                            const next: SessionPermissionRule[] = [
                              ...rules,
                              {
                                id: `perm-m-${Date.now().toString(36)}`,
                                pattern: pat,
                                action: newPermAction,
                                description: 'Добавлено из Mobile Approvals',
                              },
                            ];
                            await bridge.savePermissionRules(activeSession.id, next);
                            setNewPermPattern('');
                          }}
                          className="pt-1.5 flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={newPermPattern}
                            onChange={(e) => setNewPermPattern(e.target.value)}
                            aria-label="Шаблон нового правила"
                            placeholder="Напр. shell:npm test*"
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[11px] text-white focus:outline-none focus:border-cyan-500"
                          />
                          <select
                            aria-label="Действие нового правила"
                            value={newPermAction}
                            onChange={(e) => setNewPermAction(e.target.value as SessionPermissionRule['action'])}
                            className="shrink-0 px-1.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-[10px] uppercase text-slate-200"
                          >
                            <option value="allow">allow</option>
                            <option value="ask">ask</option>
                            <option value="deny">deny</option>
                          </select>
                          <button
                            type="submit"
                            disabled={!newPermPattern.trim()}
                            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-cyan-700 hover:bg-cyan-600 text-[11px] font-medium text-white disabled:opacity-40"
                          >
                            +
                          </button>
                        </form>
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* All Pending Colored Diff Proposals */}
              <div className="p-3.5 rounded-xl bg-[#111827] border border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-white flex items-center justify-between">
                  <span>Очередь Diff-патчей ({allPendingDiffs.length})</span>
                  <span className="font-mono text-[10px] text-cyan-400">Все сессии</span>
                </div>
                {allPendingDiffs.length === 0 ? (
                  <div className="text-xs text-slate-400 py-1">
                    Нет ожидающих код-патчей. Предложенные агентами или из IDE diff появятся здесь для проверки с телефона.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {allPendingDiffs.map(({ sessionId, sessionTitle, proposal }) => (
                      <MobileDiffViewer
                        key={proposal.id}
                        filePath={proposal.filePath}
                        title={`${sessionTitle.split('·')[0].trim()} · ${proposal.title}`}
                        unifiedDiff={proposal.unifiedDiff}
                        addedLines={proposal.addedLines}
                        removedLines={proposal.removedLines}
                        status={proposal.status}
                        defaultExpanded={allPendingDiffs.length === 1}
                        onApply={() => void bridge.resolveDiff(sessionId, proposal.id, 'apply')}
                        onReject={() => void bridge.resolveDiff(sessionId, proposal.id, 'reject')}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Account Hot-Switch */}
              <div className="p-3.5 rounded-xl bg-[#111827] border border-slate-800 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <Cpu className="w-4 h-4 text-blue-400" />
                  <span>Быстрый переключатель аккаунтов (OmniSwitch)</span>
                </div>
                <div className="space-y-1.5">
                  {(appState?.accounts ?? []).map((acc) => {
                    const isActive = acc.status === 'active';
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => void handleActivateAccount(acc.id)}
                        className={`w-full p-2.5 rounded-lg border text-left flex items-center justify-between gap-2 transition-colors ${
                          isActive
                            ? 'bg-blue-950/50 border-blue-600 text-white'
                            : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{acc.label}</div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {acc.provider} · {acc.stickyIp}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono shrink-0 text-emerald-400">
                          {isActive ? 'АКТИВЕН' : `5h: ${acc.quota5hPct}%`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
          {tab === 'windows' && (
            <MobileWindowsPanel onHitlBadgeChange={setWinHitlCount} />
          )}
        </main>

        {/* Bottom Safe-Area Native Tab Bar */}
        <nav
          aria-label="Мобильная навигация"
          className="shrink-0 grid grid-cols-6 border-t border-slate-800 bg-[#0E131F] pb-[env(safe-area-inset-bottom)]"
        >
          {(
            [
              { id: 'agents', label: 'Агенты', icon: Bot, badge: badges.runningCount > 0 ? badges.runningCount : undefined, badgeColor: 'bg-emerald-500' },
              { id: 'files', label: 'Файлы', icon: FolderGit2 },
              { id: 'dag', label: 'Рой', icon: Layers },
              { id: 'terminal', label: 'PTY', icon: Terminal },
              { id: 'windows', label: 'ПК·Эмул', icon: Monitor, badge: winHitlCount > 0 ? winHitlCount : undefined, badgeColor: 'bg-sky-400' },
              { id: 'approvals', label: 'Аппрувы', icon: ShieldAlert, badge: badges.totalAttentionCount, badgeColor: 'bg-amber-500' },
            ] as Array<{
              id: MobileTab;
              label: string;
              icon: React.ComponentType<{ className?: string }>;
              badge?: number;
              badgeColor?: string;
            }>
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative py-2.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  active ? accentText : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate max-w-full px-0.5">{item.label}</span>
                {item.badge && item.badge > 0 ? (
                  <span
                    className={`absolute top-1.5 right-3 min-w-[16px] h-4 px-1 rounded-full ${item.badgeColor || 'bg-amber-500'} text-[#0B0F17] text-[9px] font-bold flex items-center justify-center`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Mobile Power Tools Sheet (Templates, Search, Bookmarks, Guardrails) */}
      <MobilePowerToolsSheet
        open={showPowerTools}
        initialTab={powerToolsTab}
        activeSessionId={activeSession?.id}
        bookmarksVersion={bookmarksVersion}
        accentBg={accentBg}
        onClose={() => setShowPowerTools(false)}
        onInsertTemplate={(body) => {
          setPromptInput((prev) => (prev.trim() ? `${prev.trim()}\n${body}` : body));
          voiceBaseRef.current = body;
          setMobileNotice('Шаблон вставлен в поле ввода.');
        }}
        onJumpToSession={(sid) => {
          setActiveSessionId(sid);
          setTab('agents');
          setMobileNotice('Открыта выбранная сессия.');
        }}
        onNotify={(msg) => setMobileNotice(msg)}
        onSessionsChanged={async () => {
          await bridge.refreshStatus();
        }}
      />

      {/* Session Settings, Subagents, Permissions, Prompt Queue, Alerts & Wake Lock Drawer */}
      <MobileSessionSettingsDrawer
        open={showSettingsDrawer}
        session={activeSession}
        allSessions={bridge.sessions}
        accentBg={accentBg}
        alertsEnabled={prefs.alerts}
        notificationPermission={notifPerm}
        hapticsEnabled={prefs.haptics}
        soundEnabled={prefs.sound}
        wakeLockEnabled={prefs.wakeLock}
        wakeLockActive={wakeLock.active}
        wakeLockSupported={wakeLock.supported}
        voiceLang={voice.voiceLang}
        providers={appState?.llmProviders ?? []}
        llmModels={appState?.llmModels ?? []}
        daemons={bridge.status?.hostDaemons ?? []}
        skills={appState?.skills ?? []}
        mcpServers={appState?.mcpServers ?? []}
        onChangeVoiceLang={voice.setVoiceLang}
        onClose={() => setShowSettingsDrawer(false)}
        onSelectSession={(sid) => setActiveSessionId(sid)}
        onSpawnSubagent={async (role: SubagentRole, task: string) => {
          if (!activeSession) return;
          await bridge.spawnSubagent(activeSession.id, { role, task, autoRun: true });
          setMobileNotice(`Запущен субагент (${role}).`);
        }}
        onMergeSubagent={async (childId: string) => {
          if (!activeSession) return;
          await bridge.mergeSubagent(activeSession.id, childId);
          setMobileNotice('Результат субагента слит в родительский тред.');
        }}
        onSavePermissionRules={async (rules: SessionPermissionRule[]) => {
          if (!activeSession) return;
          await bridge.savePermissionRules(activeSession.id, rules);
        }}
        onUpdateSession={async (patch) => {
          if (!activeSession) return;
          await bridge.updateSession(activeSession.id, patch);
        }}
        onCreateWorktree={async () => {
          if (!activeSession) return;
          const wt = await bridge.createSessionWorktree(activeSession.id, { autoInitGitIfMissing: true });
          setMobileNotice(`Создан Worktree: ${wt.branch || wt.slug}.`);
        }}
        onEnqueuePrompt={async (prompt) => {
          if (!activeSession) return;
          await bridge.enqueuePrompt(activeSession.id, prompt);
        }}
        onRemoveQueued={async (index) => {
          if (!activeSession) return;
          await bridge.removeQueuedPrompt(activeSession.id, index);
        }}
        onClearQueue={async () => {
          if (!activeSession) return;
          await bridge.clearPromptQueue(activeSession.id);
        }}
        onRunQueuedNow={async (prompt) => {
          if (!activeSession) return;
          setShowSettingsDrawer(false);
          await bridge.sendSessionPrompt(activeSession.id, prompt);
        }}
        onFork={async () => {
          if (!activeSession) return;
          const forked = await bridge.forkSession(activeSession.id);
          setActiveSessionId(forked.id);
          setMobileNotice(`Создана ветка «${forked.title}».`);
        }}
        onClearSession={async () => {
          if (!activeSession) return;
          await bridge.clearSession(activeSession.id);
        }}
        onDeleteSession={async () => {
          if (!activeSession) return;
          await bridge.deleteSession(activeSession.id);
          setActiveSessionId('');
        }}
        onToggleAlerts={handleToggleAlerts}
        onToggleHaptics={() => updatePrefs({ haptics: !prefs.haptics })}
        onToggleSound={() => updatePrefs({ sound: !prefs.sound })}
        onToggleWakeLock={() => updatePrefs({ wakeLock: !prefs.wakeLock })}
        savedMacros={bridge.savedMacros}
        onCreateMacro={async (cmd, title, prompt) => {
          await bridge.createMacro(cmd, title, prompt);
        }}
        onRemoveMacro={async (macroId) => {
          await bridge.removeMacro(macroId);
        }}
        onExportTranscript={() => {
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
        }}
      />

      {/* QR Pairing, PWA Install & Devices Sheet */}
      {showConnectSheet && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-3">
          <div className="w-full max-w-xl max-h-[88dvh] rounded-t-2xl sm:rounded-2xl bg-[#0E131F] border border-slate-700 flex flex-col overflow-hidden">
            <div className="shrink-0 px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <QrCode className="w-4 h-4 text-cyan-400" />
                <span>Подключение телефона, QR и PWA</span>
              </div>
              <button
                type="button"
                aria-label="Закрыть подключение"
                onClick={() => setShowConnectSheet(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
              {/* Install as native PWA */}
              <div className="p-3.5 rounded-xl bg-[#111827] border border-slate-800 space-y-2.5">
                <div className="text-sm font-semibold text-white">Установка как приложения (PWA)</div>
                <p className="text-xs text-slate-400">
                  Полноэкранный режим на Android/iOS с голосовым вводом, push-уведомлениями, Wake Lock и WebSocket-мостом к агентам.
                </p>
                <PWAInstallButton />
              </div>

              {/* Claim Device via 6-digit PIN */}
              <form
                onSubmit={handleClaimPin}
                className="p-3.5 rounded-xl bg-[#111827] border border-slate-800 space-y-2.5"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <KeyRound className="w-4 h-4 text-blue-400" />
                  <span>Привязать телефон по 6-значному PIN</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder={bridge.status?.activeTicket.pin ? `PIN (${bridge.status.activeTicket.pin})` : '6 цифр PIN'}
                    className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 font-mono text-xs text-white"
                  />
                  <input
                    type="text"
                    value={customDevName}
                    onChange={(e) => setCustomDevName(e.target.value)}
                    placeholder="Имя устройства"
                    className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  className={`w-full py-2 rounded-lg text-xs font-medium text-white ${accentBg} ${accentBgHover}`}
                >
                  Подключить устройство к /ws/remote
                </button>
                {pairFeedback && (
                  <div className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-800/60 rounded-lg px-2.5 py-2">
                    {pairFeedback}
                  </div>
                )}
              </form>

              {/* Active Pairing QR & Share Link */}
              {bridge.status && (
                <div className="p-3.5 rounded-xl bg-[#111827] border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold text-white">
                      <QrCode className="w-4 h-4 text-cyan-400" />
                      <span>QR и PIN для второго устройства</span>
                    </div>
                    <span className="font-mono text-sm font-bold tracking-widest text-cyan-300">
                      {bridge.status.activeTicket.pin}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <img
                      src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(bridge.status.qrSvg)}`}
                      alt="QR-код сопряжения"
                      className="w-28 h-28 shrink-0 rounded-lg overflow-hidden bg-white p-1.5 object-contain"
                    />
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="text-[11px] font-mono text-slate-400 break-all line-clamp-3">
                        {bridge.status.mobileUrl}
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText('mob-url', bridge.status!.mobileUrl)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800 text-xs text-white hover:bg-slate-700"
                      >
                        {copiedId === 'mob-url' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === 'mob-url' ? 'Скопировано' : 'Копировать ссылку'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Live Server Configuration Status (/api/health) */}
              <div className="p-3.5 rounded-xl bg-[#111827] border border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">Статус сервера и интеграций</span>
                  {serverHealthMeta && (
                    <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                      {serverHealthMeta.appVersion} · {serverHealthMeta.rssMb} МБ · {serverHealthMeta.uptimeSec} с
                    </span>
                  )}
                </div>
                {serverHealthBusy && !serverHealthCfg ? (
                  <div className="text-[11px] font-mono text-slate-400">Проверка /api/health…</div>
                ) : serverHealthCfg ? (
                  <div className="grid grid-cols-2 gap-1.5 text-[10px] font-mono">
                    {[
                      { label: 'Gemini API', ok: serverHealthCfg.geminiApiConfigured, val: serverHealthCfg.geminiApiConfigured ? 'подключён' : 'не задан' },
                      {
                        label: 'AG Proxy',
                        ok: serverHealthCfg.antigravityProxyRunning,
                        val: serverHealthCfg.antigravityProxyRunning ? `:${serverHealthCfg.antigravityProxyPort}` : 'выкл',
                      },
                      { label: 'WS /ws/remote', ok: serverHealthCfg.remoteBridgeWsEnabled, val: serverHealthCfg.remoteBridgeWsEnabled ? 'активен' : 'выкл' },
                      { label: 'PWA Dist', ok: serverHealthCfg.distBuilt, val: serverHealthCfg.distBuilt ? 'собран' : 'нет' },
                      { label: 'APP_URL', ok: serverHealthCfg.appUrlConfigured, val: serverHealthCfg.appUrlConfigured ? 'настроен' : 'не задан' },
                      {
                        label: 'GitHub OAuth',
                        ok: serverHealthCfg.githubOAuthConfigured || serverHealthCfg.githubTokenConfigured,
                        val: serverHealthCfg.githubOAuthConfigured
                          ? 'OAuth'
                          : serverHealthCfg.githubTokenConfigured
                            ? 'Token'
                            : 'не задан',
                      },
                    ].map((row) => (
                      <div
                        key={row.label}
                        className="px-2 py-1.5 rounded-lg bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-1"
                      >
                        <span className="text-slate-400 truncate">{row.label}</span>
                        <span className={row.ok ? 'text-emerald-400 shrink-0' : 'text-amber-400 shrink-0'}>
                          {row.val}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] font-mono text-amber-300">Не удалось получить /api/health</div>
                )}
              </div>

              {/* Paired Devices List */}
              <div className="p-3.5 rounded-xl bg-[#111827] border border-slate-800 space-y-2">
                <div className="text-xs font-semibold text-slate-200">
                  Подключённые устройства и CLI-демоны ({bridge.status?.devices.length ?? 0})
                </div>
                {(bridge.status?.devices ?? []).map((dev) => (
                  <div
                    key={dev.id}
                    className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            dev.online ? 'bg-emerald-400' : 'bg-slate-600'
                          }`}
                        />
                        <span className="truncate">{dev.name}</span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {dev.role} · {dev.tokenPreview}
                      </div>
                    </div>
                    {dev.id !== 'dev-local-host' && (
                      <button
                        type="button"
                        aria-label={`Отозвать ${dev.name}`}
                        onClick={() => void bridge.revokeDevice(dev.id)}
                        className="p-1.5 rounded text-slate-400 hover:text-red-400 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Agent Session Modal */}
      {showNewSession && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-3">
          <div className="w-full max-w-sm rounded-xl bg-[#0E131F] border border-slate-700 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-white">Новая удалённая сессия агента</span>
              <button
                type="button"
                onClick={() => setShowNewSession(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {CODER_OPTIONS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setNewSessionCoder(c.id)}
                  className={`p-2.5 rounded-lg border text-left text-xs font-medium ${
                    newSessionCoder === c.id
                      ? `${accentBg} border-transparent text-white`
                      : 'bg-slate-950 border-slate-800 text-slate-300'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void handleCreateSession()}
              className={`w-full py-2.5 rounded-lg text-xs font-semibold text-white ${accentBg} ${accentBgHover}`}
            >
              Создать и подключить
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
