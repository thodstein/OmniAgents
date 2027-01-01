import React, { useState } from 'react';
import {
  Archive,
  Bell,
  BellOff,
  BookmarkPlus,
  Download,
  GitFork,
  ListPlus,
  Lock,
  Pin,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Vibrate,
  Volume2,
  X,
} from 'lucide-react';
import { apiPost } from '../../api/client';
import type {
  ExecutionBackend,
  PermissionPolicy,
  ReasoningEffort,
  RemoteAgentSession,
  RemoteCoderKind,
  SessionSlashMacro,
} from '../../hooks/useRemoteBridge';
import { MOBILE_MODEL_PRESETS } from '../../engine/mobile_control_helpers';
import type { SessionPermissionRule, SubagentRole } from '../../engine/agent_client_helpers';
import { AgentSubagentsPermissionsPanel } from '../AgentSubagentsPermissionsPanel';

interface MobileSessionSettingsDrawerProps {
  open: boolean;
  session: RemoteAgentSession | null;
  allSessions: RemoteAgentSession[];
  accentBg: string;
  alertsEnabled: boolean;
  notificationPermission: string;
  hapticsEnabled: boolean;
  soundEnabled: boolean;
  wakeLockEnabled: boolean;
  wakeLockActive: boolean;
  wakeLockSupported: boolean;
  voiceLang: 'ru-RU' | 'en-US';
  providers?: Array<{ id: string; name: string; format: string; isLocal: boolean; enabled: boolean }>;
  llmModels?: Array<{ id: string; modelId: string; displayName: string; providerId: string; enabled: boolean }>;
  daemons?: Array<{ deviceId: string; deviceName: string; daemonCoder?: RemoteCoderKind; daemonCwd?: string }>;
  skills?: Array<{ id: string; title: string; category: string }>;
  mcpServers?: Array<{ id: string; domainName: string; stack: string }>;
  onChangeVoiceLang: (lang: 'ru-RU' | 'en-US') => void;
  onClose: () => void;
  onSelectSession: (sessionId: string) => void;
  onSpawnSubagent: (role: SubagentRole, task: string) => Promise<void>;
  onMergeSubagent: (childSessionId: string) => Promise<void>;
  onSavePermissionRules: (rules: SessionPermissionRule[]) => Promise<void>;
  onUpdateSession: (patch: {
    title?: string;
    model?: string;
    coder?: RemoteCoderKind;
    executionBackend?: ExecutionBackend;
    providerId?: string | null;
    daemonDeviceId?: string | null;
    pinnedSkills?: string[];
    pinnedMcps?: string[];
    reasoningEffort?: ReasoningEffort;
    permissionPolicy?: PermissionPolicy;
    customRules?: string;
    spendCapUsd?: number;
    subRouterEnabled?: boolean;
    pinned?: boolean;
    archived?: boolean;
    autoAccept?: boolean;
  }) => Promise<void>;
  onCreateWorktree?: () => Promise<void>;
  onEnqueuePrompt: (prompt: string) => Promise<void>;
  onRemoveQueued: (index: number) => Promise<void>;
  onClearQueue: () => Promise<void>;
  onRunQueuedNow: (prompt: string) => Promise<void>;
  onFork: () => Promise<void>;
  onClearSession: () => Promise<void>;
  onDeleteSession: () => Promise<void>;
  onToggleAlerts: () => Promise<void>;
  onToggleHaptics: () => void;
  onToggleSound: () => void;
  onToggleWakeLock: () => void;
  savedMacros: SessionSlashMacro[];
  onCreateMacro: (command: string, title: string, prompt: string) => Promise<void>;
  onRemoveMacro: (macroId: string) => Promise<void>;
  onExportTranscript: () => void;
}

export const MobileSessionSettingsDrawer: React.FC<MobileSessionSettingsDrawerProps> = ({
  open,
  session,
  allSessions,
  accentBg,
  alertsEnabled,
  notificationPermission,
  hapticsEnabled,
  soundEnabled,
  wakeLockEnabled,
  wakeLockActive,
  wakeLockSupported,
  voiceLang,
  providers = [],
  llmModels = [],
  daemons = [],
  skills = [],
  mcpServers = [],
  onChangeVoiceLang,
  onClose,
  onSelectSession,
  onSpawnSubagent,
  onMergeSubagent,
  onSavePermissionRules,
  onUpdateSession,
  onCreateWorktree,
  onEnqueuePrompt,
  onRemoveQueued,
  onClearQueue,
  onRunQueuedNow,
  onFork,
  onClearSession,
  onDeleteSession,
  onToggleAlerts,
  onToggleHaptics,
  onToggleSound,
  onToggleWakeLock,
  savedMacros,
  onCreateMacro,
  onRemoveMacro,
  onExportTranscript,
}) => {
  const [queueDraft, setQueueDraft] = useState('');
  const [rulesDraft, setRulesDraft] = useState('');
  const [rulesLoadedFor, setRulesLoadedFor] = useState<string>('');
  const [macroCmd, setMacroCmd] = useState('');
  const [macroPrompt, setMacroPrompt] = useState('');
  const [macroBusy, setMacroBusy] = useState(false);
  const [skillFilter, setSkillFilter] = useState('');
  const [wtCreating, setWtCreating] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [titleLoadedFor, setTitleLoadedFor] = useState('');
  const [harvestingDistill, setHarvestingDistill] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  if (!open || !session) return null;

  if (rulesLoadedFor !== session.id) {
    setRulesLoadedFor(session.id);
    setRulesDraft(session.customRules || '');
  }
  if (titleLoadedFor !== session.id) {
    setTitleLoadedFor(session.id);
    setTitleDraft(session.title || '');
  }

  const flash = (msg: string) => {
    setSavedNotice(msg);
    window.setTimeout(() => setSavedNotice(null), 1600);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-3">
      <div className="w-full max-w-xl max-h-[88dvh] rounded-t-2xl sm:rounded-2xl bg-[#0E131F] border border-slate-700 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">Настройки сессии</div>
              <div className="text-[10px] font-mono text-slate-400 truncate">
                {session.coder} · {session.model}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть настройки сессии"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 text-xs">
          {savedNotice && (
            <div className="px-3 py-1.5 rounded-lg bg-emerald-950/60 border border-emerald-800/70 text-emerald-200 font-mono text-[11px]">
              {savedNotice}
            </div>
          )}

          {/* Session Pin / Auto-Accept / Archive Toggles */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={async () => {
                const next = !session.pinned;
                await onUpdateSession({ pinned: next });
                flash(next ? 'Сессия закреплена' : 'Сессия откреплена');
              }}
              className={`min-h-[38px] px-2 py-1.5 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors ${
                session.pinned
                  ? 'bg-amber-950/60 border-amber-500 text-amber-200'
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              <Pin className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{session.pinned ? 'Закреплена' : 'Закрепить'}</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const next = !session.autoAccept;
                await onUpdateSession({ autoAccept: next });
                flash(next ? 'Auto-Accept включён (deny приоритетнее)' : 'Auto-Accept выключен');
              }}
              className={`min-h-[38px] px-2 py-1.5 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors ${
                session.autoAccept
                  ? 'bg-emerald-950/60 border-emerald-500 text-emerald-200'
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Auto-Accept</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                const next = !session.archived;
                await onUpdateSession({ archived: next });
                flash(next ? 'Перемещено в архив' : 'Восстановлено из архива');
              }}
              className={`min-h-[38px] px-2 py-1.5 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors ${
                session.archived
                  ? 'bg-indigo-950/60 border-indigo-500 text-indigo-200'
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              <Archive className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{session.archived ? 'Из архива' : 'В архив'}</span>
            </button>
          </div>

          {/* Inline Session Rename + One-Tap OmniDistill Trace Harvest */}
          <div className="space-y-2">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const nextTitle = titleDraft.trim();
                if (!nextTitle) return;
                await onUpdateSession({ title: nextTitle });
                flash('Название сессии обновлено');
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                aria-label="Название сессии"
                placeholder="Название сессии..."
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-white focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                disabled={!titleDraft.trim() || titleDraft.trim() === session.title}
                className="shrink-0 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] text-slate-100 disabled:opacity-40"
              >
                Переименовать
              </button>
            </form>
            <button
              type="button"
              disabled={harvestingDistill}
              onClick={async () => {
                if (harvestingDistill) return;
                setHarvestingDistill(true);
                try {
                  const res = await apiPost<{ ok: boolean; harvestedCount: number; redactedSecrets: number }>(
                    '/api/distill/harvest-session',
                    { sessionId: session.id },
                  );
                  flash(`В OmniDistill сохранено: ${res.harvestedCount} (скрыто секретов: ${res.redactedSecrets})`);
                } catch (err) {
                  flash(`Ошибка Distill: ${(err as Error).message}`);
                } finally {
                  setHarvestingDistill(false);
                }
              }}
              className="w-full py-1.5 px-3 rounded-lg bg-violet-950/60 hover:bg-violet-900/60 border border-violet-700/80 text-[11px] font-medium text-violet-200 disabled:opacity-50"
            >
              {harvestingDistill ? 'Экспорт трассы…' : 'Сохранить трассу в OmniDistill'}
            </button>
          </div>

          {/* Effort & Permission Policy */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">Глубина рассуждений (Effort)</div>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-950 border border-slate-800">
                {(['low', 'medium', 'high'] as ReasoningEffort[]).map((eff) => (
                  <button
                    key={eff}
                    type="button"
                    onClick={async () => {
                      await onUpdateSession({ reasoningEffort: eff });
                      flash(`Усилие: ${eff}`);
                    }}
                    className={`py-1.5 rounded text-[11px] font-mono uppercase ${
                      session.reasoningEffort === eff ? `${accentBg} text-white` : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {eff}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">Политика прав (HITL)</div>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-950 border border-slate-800">
                {(
                  [
                    { id: 'ask_hitl', label: 'HITL' },
                    { id: 'auto_read', label: 'Read+' },
                    { id: 'read_only', label: 'RO' },
                  ] as Array<{ id: PermissionPolicy; label: string }>
                ).map((pol) => (
                  <button
                    key={pol.id}
                    type="button"
                    onClick={async () => {
                      await onUpdateSession({ permissionPolicy: pol.id });
                      flash(`Политика: ${pol.label}`);
                    }}
                    className={`py-1.5 rounded text-[11px] font-mono ${
                      session.permissionPolicy === pol.id ? `${accentBg} text-white` : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {pol.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Subagents & Granular Permission Matrix (OpenCode + Antigravity Mobile Parity) */}
          <div className="dark p-3 rounded-xl bg-slate-950 border border-slate-800">
            <AgentSubagentsPermissionsPanel
              activeSession={session}
              allSessions={allSessions}
              onSelectSession={(sid) => {
                onSelectSession(sid);
                onClose();
              }}
              onSpawnSubagent={async (role, task) => {
                await onSpawnSubagent(role, task);
                flash(`Субагент (${role}) запущен`);
              }}
              onMergeSubagent={async (childId) => {
                await onMergeSubagent(childId);
                flash('Результат субагента слит в родителя');
              }}
              onSavePermissionRules={async (rules) => {
                await onSavePermissionRules(rules);
                flash(`Сохранено правил: ${rules.length}`);
              }}
            />
          </div>

          {/* Git Worktree Isolation & Task Sub-Router / Spend Cap */}
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-slate-300">Изоляция Git Worktree</div>
                <div className="text-[10px] font-mono text-slate-400 truncate">
                  {session.worktreeBranch ? `ветка: ${session.worktreeBranch}` : 'основное дерево проекта'}
                </div>
              </div>
              {onCreateWorktree && (
                <button
                  type="button"
                  disabled={wtCreating}
                  onClick={async () => {
                    setWtCreating(true);
                    try {
                      await onCreateWorktree();
                      flash('Worktree создан');
                    } finally {
                      setWtCreating(false);
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium disabled:opacity-50 shrink-0"
                >
                  {wtCreating ? 'Создаю…' : session.worktreeBranch ? 'Новый WT' : 'Создать Worktree'}
                </button>
              )}
            </div>

            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 font-medium">
                <input
                  type="checkbox"
                  checked={session.subRouterEnabled !== false}
                  onChange={async (e) => {
                    await onUpdateSession({ subRouterEnabled: e.target.checked });
                    flash(e.target.checked ? 'Sub-Router включён' : 'Sub-Router выключен');
                  }}
                  className="rounded border-slate-700 bg-slate-900"
                />
                Task Sub-Router (авто-подбор модели)
              </label>
              <div className="flex items-center gap-1">
                <span className="text-[10px] text-slate-400 font-mono">Лимит:</span>
                {[0.5, 2, 5, 10].map((cap) => {
                  const activeCap = (session.spendCapUsd ?? 5) === cap;
                  return (
                    <button
                      key={cap}
                      type="button"
                      onClick={async () => {
                        await onUpdateSession({ spendCapUsd: cap });
                        flash(`Лимит: $${cap}`);
                      }}
                      className={`px-2 py-0.5 rounded font-mono text-[10px] border ${
                        activeCap
                          ? `${accentBg} border-transparent text-white`
                          : 'bg-slate-900 border-slate-800 text-slate-300'
                      }`}
                    >
                      ${cap}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Coder & Execution Backend Binding */}
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">Кодер / Агент</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['antigravity', 'Antigravity'],
                    ['claude_code', 'Claude'],
                    ['codex', 'Codex'],
                    ['opencode', 'OpenCode'],
                    ['cursor', 'Cursor'],
                    ['omnicoder', 'OmniCoder'],
                  ] as Array<[RemoteCoderKind, string]>
                ).map(([cId, cLabel]) => (
                  <button
                    key={cId}
                    type="button"
                    onClick={async () => {
                      await onUpdateSession({ coder: cId });
                      flash(`Кодер: ${cLabel}`);
                    }}
                    className={`min-h-[38px] px-2 py-1.5 rounded-lg border text-[11px] font-medium transition-colors ${
                      session.coder === cId
                        ? `${accentBg} border-transparent text-white`
                        : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {cLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">Бэкенд выполнения</div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {(
                  [
                    ['auto', 'Auto'],
                    ['host_daemon', 'Host CLI'],
                    ['custom_provider', 'Provider / LLM'],
                    ['gemini_api', 'Gemini API'],
                    ['local_pipeline', 'Локальный'],
                  ] as Array<[ExecutionBackend, string]>
                ).map(([bId, bLabel]) => {
                  const cur = session.executionBackend || 'auto';
                  return (
                    <button
                      key={bId}
                      type="button"
                      onClick={async () => {
                        await onUpdateSession({ executionBackend: bId });
                        flash(`Бэкенд: ${bLabel}`);
                      }}
                      className={`min-h-[38px] px-2 py-1.5 rounded-lg border text-[11px] font-mono transition-colors ${
                        cur === bId
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {bLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {providers.length > 0 && (
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-300 block">
                  Провайдер / Endpoint
                </label>
                <select
                  aria-label="Провайдер для мобильной сессии"
                  value={session.providerId || ''}
                  onChange={async (e) => {
                    const pid = e.target.value || null;
                    const matchedModel = pid
                      ? llmModels.find((m) => m.enabled && m.providerId === pid)
                      : undefined;
                    await onUpdateSession({
                      providerId: pid,
                      ...(pid ? { executionBackend: 'custom_provider' as ExecutionBackend } : {}),
                      ...(matchedModel ? { model: matchedModel.modelId } : {}),
                    });
                    flash(pid ? `Провайдер привязан${matchedModel ? ` (${matchedModel.modelId})` : ''}` : 'Провайдер сброшен');
                  }}
                  className="w-full min-h-[40px] px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                >
                  <option value="">Автовыбор по модели</option>
                  {providers.filter((p) => p.enabled).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.isLocal ? 'Local' : p.format})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
                <span>Host CLI Daemon (ПК)</span>
                <span className="font-mono text-[10px] text-slate-400">
                  {daemons.length} онлайн
                </span>
              </div>
              {daemons.length > 0 ? (
                <select
                  aria-label="Host CLI демон для мобильной сессии"
                  value={session.daemonDeviceId || ''}
                  onChange={async (e) => {
                    const did = e.target.value || null;
                    await onUpdateSession({
                      daemonDeviceId: did,
                      ...(did ? { executionBackend: 'host_daemon' as ExecutionBackend } : {}),
                    });
                    flash(did ? 'CLI-демон привязан' : 'CLI-демон отвязан');
                  }}
                  className="w-full min-h-[40px] px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white"
                >
                  <option value="">Без привязки к CLI-демону</option>
                  {daemons.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.deviceName} ({d.daemonCoder || 'cli'})
                    </option>
                  ))}
                </select>
              ) : (
                <div className="text-[11px] font-mono text-slate-500">
                  Нет онлайн-демонов ПК. Запустите daemon.mjs на компьютере или выберите Cloud/Local бэкенд.
                </div>
              )}
            </div>
          </div>

          {/* Model Preset + Enabled LLM Models Switcher */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-semibold text-slate-300">Модель сессии</div>
              <button
                type="button"
                onClick={async () => {
                  await onUpdateSession({
                    executionBackend: 'custom_provider',
                    providerId: 'prov-omniroute',
                    model: 'omniroute/auto',
                  });
                  flash('OmniRoute Auto (429 Failover)');
                }}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-emerald-600/60 bg-emerald-950/40 text-emerald-300 text-[10px] font-mono whitespace-nowrap"
              >
                OmniRoute Auto (429 Failover)
              </button>
            </div>
            <div className="grid grid-cols-1 gap-1.5 max-h-52 overflow-y-auto">
              {(() => {
                const list: Array<{ id: string; label: string; tag: string }> = [];
                const seen = new Set<string>();
                for (const m of llmModels.filter((x) => x.enabled)) {
                  if (!seen.has(m.modelId)) {
                    seen.add(m.modelId);
                    list.push({ id: m.modelId, label: m.modelId, tag: m.displayName });
                  }
                }
                for (const preset of MOBILE_MODEL_PRESETS) {
                  if (!seen.has(preset.id)) {
                    seen.add(preset.id);
                    list.push(preset);
                  }
                }
                return list.map((m) => {
                  const active = session.model === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={async () => {
                        await onUpdateSession({ model: m.id });
                        flash(`Модель: ${m.label}`);
                      }}
                      className={`min-h-[40px] px-3 py-2 rounded-lg border flex items-center justify-between gap-2 text-left ${
                        active
                          ? 'bg-blue-950/50 border-blue-500 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span className="truncate font-mono text-[11px]">{m.label}</span>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0 truncate max-w-[140px]">{m.tag}</span>
                    </button>
                  );
                });
              })()}
            </div>
          </div>

          {/* Quick Skills & MCP Toggles */}
          {(skills.length > 0 || mcpServers.length > 0) && (
            <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-white">
                  Навыки и MCP сессии
                </span>
                <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                  {session.pinnedSkills.length} нав. · {session.pinnedMcps.length} MCP
                </span>
              </div>
              <input
                type="text"
                value={skillFilter}
                onChange={(e) => setSkillFilter(e.target.value)}
                placeholder="Фильтр навыков и MCP..."
                className="w-full px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-indigo-500"
              />
              {skills.length > 0 && (
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {skills
                    .filter((s) => {
                      const q = skillFilter.trim().toLowerCase();
                      return !q || s.id.toLowerCase().includes(q) || s.title.toLowerCase().includes(q);
                    })
                    .slice(0, 12)
                    .map((s) => {
                      const pinned = session.pinnedSkills.includes(s.id);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={async () => {
                            const next = pinned
                              ? session.pinnedSkills.filter((x) => x !== s.id)
                              : [...session.pinnedSkills, s.id];
                            await onUpdateSession({ pinnedSkills: next });
                            flash(`${pinned ? 'Откреплён' : 'Закреплён'} ${s.id}`);
                          }}
                          className={`w-full min-h-[36px] px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-left text-[11px] ${
                            pinned
                              ? 'bg-indigo-950/50 border-indigo-600 text-indigo-200'
                              : 'bg-slate-900 border-slate-800 text-slate-300'
                          }`}
                        >
                          <span className="truncate font-mono">{s.id}</span>
                          <span className="text-[10px] shrink-0">{pinned ? '✓' : '+'}</span>
                        </button>
                      );
                    })}
                </div>
              )}
              {mcpServers.length > 0 && (
                <div className="space-y-1 max-h-28 overflow-y-auto pt-1 border-t border-slate-800">
                  {mcpServers
                    .filter((m) => {
                      const q = skillFilter.trim().toLowerCase();
                      return !q || m.id.toLowerCase().includes(q) || m.domainName.toLowerCase().includes(q);
                    })
                    .slice(0, 12)
                    .map((m) => {
                      const pinned = session.pinnedMcps.includes(m.id);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={async () => {
                            const next = pinned
                              ? session.pinnedMcps.filter((x) => x !== m.id)
                              : [...session.pinnedMcps, m.id];
                            await onUpdateSession({ pinnedMcps: next });
                            flash(`${pinned ? 'Откреплён' : 'Закреплён'} ${m.id}`);
                          }}
                          className={`w-full min-h-[36px] px-2.5 py-1.5 rounded-lg border flex items-center justify-between gap-2 text-left text-[11px] ${
                            pinned
                              ? 'bg-emerald-950/50 border-emerald-600 text-emerald-200'
                              : 'bg-slate-900 border-slate-800 text-slate-300'
                          }`}
                        >
                          <span className="truncate font-mono">{m.id}</span>
                          <span className="text-[10px] shrink-0">{pinned ? '✓' : '+'}</span>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>
          )}

          {/* Prompt Queue (inspired by Hapi / Happy Coder async steering) */}
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
                <ListPlus className="w-3.5 h-3.5 text-cyan-400" />
                <span>Очередь промптов ({session.promptQueue.length})</span>
              </div>
              {session.promptQueue.length > 0 && (
                <button
                  type="button"
                  onClick={() => void onClearQueue()}
                  className="text-[10px] font-mono text-rose-400 hover:underline"
                >
                  Очистить
                </button>
              )}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!queueDraft.trim()) return;
                await onEnqueuePrompt(queueDraft.trim());
                setQueueDraft('');
                flash('Добавлено в очередь.');
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={queueDraft}
                onChange={(e) => setQueueDraft(e.target.value)}
                placeholder="Следующая задача после завершения..."
                className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                className={`shrink-0 px-3 py-2 rounded-lg text-xs font-medium text-white ${accentBg}`}
              >
                +
              </button>
            </form>
            {session.promptQueue.length > 0 && (
              <div className="space-y-1">
                {session.promptQueue.map((qp, idx) => (
                  <div
                    key={`${idx}-${qp.slice(0, 12)}`}
                    className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <span className="truncate text-[11px] text-slate-200">
                      {idx + 1}. {qp}
                    </span>
                    <div className="shrink-0 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void onRunQueuedNow(qp)}
                        aria-label="Запустить сейчас"
                        className="p-1 rounded bg-emerald-600/80 text-white shrink-0"
                      >
                        <Play className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onRemoveQueued(idx)}
                        aria-label={`Удалить пункт ${idx + 1} из очереди`}
                        className="p-1 rounded bg-slate-800 text-slate-400 hover:text-rose-400 shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Mobile Alerts & Wake Lock (inspired by OpenCode Notify & VibeTunnel) */}
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div className="text-[11px] font-semibold text-white flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
              <span>Уведомления и экран телефона</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void onToggleAlerts()}
                className={`p-2 rounded-lg border flex items-center gap-2 text-left text-[11px] ${
                  alertsEnabled
                    ? 'bg-emerald-950/50 border-emerald-700 text-emerald-200'
                    : 'bg-slate-900 border-slate-800 text-slate-300'
                }`}
              >
                {alertsEnabled ? <Bell className="w-3.5 h-3.5 shrink-0" /> : <BellOff className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">
                  Пуш {notificationPermission === 'granted' ? (alertsEnabled ? 'вкл' : 'выкл') : 'запросить'}
                </span>
              </button>
              <button
                type="button"
                onClick={onToggleHaptics}
                className={`p-2 rounded-lg border flex items-center gap-2 text-left text-[11px] ${
                  hapticsEnabled
                    ? 'bg-blue-950/50 border-blue-700 text-blue-200'
                    : 'bg-slate-900 border-slate-800 text-slate-300'
                }`}
              >
                <Vibrate className="w-3.5 h-3.5 shrink-0" />
                <span>Вибрация {hapticsEnabled ? 'вкл' : 'выкл'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleSound}
                className={`p-2 rounded-lg border flex items-center gap-2 text-left text-[11px] ${
                  soundEnabled
                    ? 'bg-indigo-950/50 border-indigo-700 text-indigo-200'
                    : 'bg-slate-900 border-slate-800 text-slate-300'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
                <span>Звук {soundEnabled ? 'вкл' : 'выкл'}</span>
              </button>
              <button
                type="button"
                disabled={!wakeLockSupported}
                onClick={onToggleWakeLock}
                className={`p-2 rounded-lg border flex items-center gap-2 text-left text-[11px] disabled:opacity-50 ${
                  wakeLockEnabled && wakeLockActive
                    ? 'bg-amber-950/50 border-amber-700 text-amber-200'
                    : 'bg-slate-900 border-slate-800 text-slate-300'
                }`}
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {!wakeLockSupported ? 'WakeLock н/д' : wakeLockEnabled ? 'Экран не гаснет' : 'WakeLock выкл'}
                </span>
              </button>
            </div>
            <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">Язык голосовой диктовки</span>
              <div className="inline-flex p-0.5 rounded bg-slate-900 border border-slate-800">
                {(['ru-RU', 'en-US'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => {
                      onChangeVoiceLang(lang);
                      flash(`Голос: ${lang}`);
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                      voiceLang === lang ? `${accentBg} text-white` : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {lang === 'ru-RU' ? 'RU' : 'EN'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Custom Rules */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">Инструкции сессии (System Rules)</div>
            <textarea
              rows={2}
              value={rulesDraft}
              onChange={(e) => setRulesDraft(e.target.value)}
              placeholder="Например: Отвечай кратко, не меняй package.json..."
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={async () => {
                await onUpdateSession({ customRules: rulesDraft });
                flash('Правила сохранены.');
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-medium"
            >
              Сохранить правила
            </button>
          </div>

          {/* Custom Slash Macros (Synced with Desktop) */}
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-semibold text-white">
              <span className="inline-flex items-center gap-1.5">
                <BookmarkPlus className="w-3.5 h-3.5 text-indigo-400" />
                Слэш-макросы ({savedMacros.length})
              </span>
              <span className="text-[10px] font-mono text-slate-400">Sync ПК↔Тлф</span>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const cmd = macroCmd.trim();
                const prompt = macroPrompt.trim();
                if (!cmd || !prompt || macroBusy) return;
                setMacroBusy(true);
                try {
                  await onCreateMacro(cmd, cmd, prompt);
                  setMacroCmd('');
                  setMacroPrompt('');
                  flash(`Макрос ${cmd.startsWith('/') ? cmd : `/${cmd}`} сохранён.`);
                } catch (err) {
                  flash(`Ошибка: ${(err as Error).message}`);
                } finally {
                  setMacroBusy(false);
                }
              }}
              className="space-y-1.5"
            >
              <input
                type="text"
                value={macroCmd}
                onChange={(e) => setMacroCmd(e.target.value)}
                placeholder="/review (имя команды)"
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 font-mono text-xs text-white focus:outline-none focus:border-indigo-500"
              />
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={macroPrompt}
                  onChange={(e) => setMacroPrompt(e.target.value)}
                  placeholder="Текст задачи для агента..."
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={macroBusy || !macroCmd.trim() || !macroPrompt.trim()}
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-40"
                >
                  +
                </button>
              </div>
            </form>
            {savedMacros.length > 0 && (
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {savedMacros.map((m) => (
                  <div
                    key={m.id}
                    className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                      <span className="font-mono text-indigo-300 font-semibold truncate">{m.command}</span>
                      <span className="text-[10px] text-slate-400 truncate">{m.prompt}</span>
                    </div>
                    <button
                      type="button"
                      aria-label={`Удалить макрос ${m.command}`}
                      onClick={async () => {
                        await onRemoveMacro(m.id);
                        flash(`Удалён ${m.command}`);
                      }}
                      className="p-1 text-slate-400 hover:text-rose-400 shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Session Danger / Lifecycle Actions */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => {
                onExportTranscript();
                flash('Экспорт .md запущен.');
              }}
              className="py-2 rounded-lg bg-slate-900 border border-slate-700 text-cyan-300 text-[11px] flex items-center justify-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              .md
            </button>
            <button
              type="button"
              onClick={async () => {
                await onFork();
                onClose();
              }}
              className="py-2 rounded-lg bg-slate-900 border border-slate-700 text-indigo-300 text-[11px] flex items-center justify-center gap-1"
            >
              <GitFork className="w-3.5 h-3.5" />
              Ветка
            </button>
            <button
              type="button"
              onClick={async () => {
                await onClearSession();
                flash('История очищена.');
              }}
              className="py-2 rounded-lg bg-slate-900 border border-slate-700 text-amber-300 text-[11px]"
            >
              Очистить
            </button>
            <button
              type="button"
              onClick={async () => {
                await onDeleteSession();
                onClose();
              }}
              className="py-2 rounded-lg bg-red-950/40 border border-red-800/70 text-red-300 text-[11px] flex items-center justify-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Удалить
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
