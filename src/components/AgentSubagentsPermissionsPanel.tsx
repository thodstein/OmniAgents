import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  GitMerge,
  Network,
  Plus,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { RemoteAgentSession } from '../hooks/useRemoteBridge';
import {
  createDefaultPermissionRules,
  evaluatePermissionRule,
  SUBAGENT_PRESETS,
  type PermissionRuleAction,
  type SessionPermissionRule,
  type SubagentRole,
} from '../engine/agent_client_helpers';

interface AgentSubagentsPermissionsPanelProps {
  activeSession: RemoteAgentSession;
  allSessions: RemoteAgentSession[];
  onSelectSession: (sessionId: string) => void;
  onSpawnSubagent: (role: SubagentRole, task: string) => Promise<void>;
  onMergeSubagent: (childSessionId: string) => Promise<void>;
  onSavePermissionRules: (rules: SessionPermissionRule[]) => Promise<void>;
}

const ROLE_ORDER: SubagentRole[] = ['explore', 'plan', 'review', 'test', 'security'];

export const AgentSubagentsPermissionsPanel: React.FC<AgentSubagentsPermissionsPanelProps> = ({
  activeSession,
  allSessions,
  onSelectSession,
  onSpawnSubagent,
  onMergeSubagent,
  onSavePermissionRules,
}) => {
  const [role, setRole] = useState<SubagentRole>('explore');
  const [taskInput, setTaskInput] = useState('');
  const [spawning, setSpawning] = useState(false);
  const [mergingId, setMergingId] = useState<string | null>(null);

  const [newPattern, setNewPattern] = useState('');
  const [newAction, setNewAction] = useState<PermissionRuleAction>('allow');
  const [newDesc, setNewDesc] = useState('');
  const [savingRules, setSavingRules] = useState(false);
  const [testTarget, setTestTarget] = useState('shell:git status --short');

  const rules: SessionPermissionRule[] = useMemo(
    () =>
      Array.isArray(activeSession.permissionRules) && activeSession.permissionRules.length > 0
        ? activeSession.permissionRules
        : createDefaultPermissionRules(),
    [activeSession.permissionRules],
  );

  const childSessions = useMemo(
    () => allSessions.filter((s) => s.parentSessionId === activeSession.id),
    [allSessions, activeSession.id],
  );

  const parentSession = useMemo(
    () => (activeSession.parentSessionId ? allSessions.find((s) => s.id === activeSession.parentSessionId) ?? null : null),
    [allSessions, activeSession.parentSessionId],
  );

  const liveEval = useMemo(
    () => evaluatePermissionRule(rules, testTarget || 'shell:echo test', Boolean(activeSession.autoAccept)),
    [rules, testTarget, activeSession.autoAccept],
  );

  const handleSpawn = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = taskInput.trim();
    if (!clean || spawning) return;
    setSpawning(true);
    try {
      await onSpawnSubagent(role, clean);
      setTaskInput('');
    } finally {
      setSpawning(false);
    }
  };

  const handleMerge = async (childId: string) => {
    if (mergingId) return;
    setMergingId(childId);
    try {
      await onMergeSubagent(childId);
    } finally {
      setMergingId(null);
    }
  };

  const handleChangeRuleAction = async (ruleId: string, action: PermissionRuleAction) => {
    if (savingRules) return;
    setSavingRules(true);
    try {
      const next = rules.map((r) => (r.id === ruleId ? { ...r, action } : r));
      await onSavePermissionRules(next);
    } finally {
      setSavingRules(false);
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    if (savingRules) return;
    setSavingRules(true);
    try {
      const next = rules.filter((r) => r.id !== ruleId);
      await onSavePermissionRules(next);
    } finally {
      setSavingRules(false);
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const pattern = newPattern.trim();
    if (!pattern || savingRules) return;
    setSavingRules(true);
    try {
      const next: SessionPermissionRule[] = [
        ...rules,
        {
          id: `perm-${Date.now().toString(36)}`,
          pattern,
          action: newAction,
          description: newDesc.trim() || undefined,
        },
      ];
      await onSavePermissionRules(next);
      setNewPattern('');
      setNewDesc('');
    } finally {
      setSavingRules(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* SECTION 1: ASYNCHRONOUS SUBAGENTS (OpenCode Parity) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <Network className="w-3.5 h-3.5 text-blue-500" />
            Асинхронные субагенты
          </span>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums">
            дочерних: {childSessions.length}
          </span>
        </div>

        {parentSession && (
          <div className="px-2.5 py-2 rounded border border-indigo-300/60 dark:border-indigo-800/70 bg-indigo-50/50 dark:bg-indigo-950/30 flex items-center justify-between gap-2 text-xs">
            <span className="truncate text-slate-700 dark:text-slate-300">
              Родитель: <strong className="text-slate-900 dark:text-slate-100">{parentSession.title}</strong>
            </span>
            <button
              type="button"
              onClick={() => onSelectSession(parentSession.id)}
              className="shrink-0 inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
            >
              Перейти
              <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Role Selector */}
        <div className="flex flex-wrap gap-1">
          {ROLE_ORDER.map((r) => {
            const preset = SUBAGENT_PRESETS[r];
            const active = role === r;
            return (
              <button
                key={r}
                type="button"
                onClick={() => setRole(r)}
                title={preset.systemRules}
                className={`px-2 py-1 rounded text-[11px] font-medium border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-blue-500'
                }`}
              >
                {preset.label.split(' ')[0]}
              </button>
            );
          })}
        </div>

        <form onSubmit={(e) => void handleSpawn(e)} className="space-y-2">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
            {SUBAGENT_PRESETS[role].label} · режим <span className="font-mono">{SUBAGENT_PRESETS[role].executionMode.toUpperCase()}</span>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={taskInput}
              onChange={(e) => setTaskInput(e.target.value)}
              aria-label="Задача для фонового субагента"
              placeholder={
                role === 'explore'
                  ? 'Например: /rg watchers или найди маршруты API…'
                  : role === 'test'
                    ? 'Например: /typecheck или /test'
                    : 'Опишите подзадачу для дочерней сессии…'
              }
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={spawning || !taskInput.trim()}
              className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap disabled:opacity-40"
            >
              {spawning ? 'Запуск…' : 'Запустить субагента'}
            </button>
          </div>
        </form>

        {/* Live Subagent Tree */}
        {childSessions.length === 0 ? (
          <div className="p-2.5 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 text-xs text-slate-500 dark:text-slate-400">
            Нет активных субагентов. Запустите роль выше или выполните в чате{' '}
            <span className="font-mono">/subagent explore /rg blake3</span>.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden">
            {childSessions.map((child) => (
              <div
                key={child.id}
                className="p-2.5 bg-white dark:bg-slate-950/60 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {child.title}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {child.subagentRole || 'sub'} · {child.coder} · {child.messages.length} сообщ. · {child.status}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectSession(child.id)}
                    className="flex-1 py-1 px-2 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 whitespace-nowrap"
                  >
                    Открыть
                  </button>
                  <button
                    type="button"
                    disabled={mergingId === child.id}
                    onClick={() => void handleMerge(child.id)}
                    className="flex-1 py-1 px-2 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium inline-flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-50"
                  >
                    <GitMerge className="w-3 h-3" />
                    {mergingId === child.id ? 'Слияние…' : 'Слить в родителя'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 2: GRANULAR PERMISSION MATRIX (allow / ask / deny) */}
      <section className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <Shield className="w-3.5 h-3.5 text-emerald-500" />
            Матрица разрешений (allow / ask / deny)
          </span>
          <span className="font-mono text-[10px] text-slate-500 tabular-nums">
            {rules.length} правил · deny &gt; Auto-Accept
          </span>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md max-h-48 overflow-y-auto">
          {rules.map((rule) => (
            <div
              key={rule.id}
              className="px-2.5 py-2 bg-white dark:bg-slate-950/60 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {rule.pattern}
                </div>
                {rule.description && (
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {rule.description}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <div
                  role="group"
                  aria-label={`Действие для правила ${rule.pattern}`}
                  className="inline-flex rounded border border-slate-200 dark:border-slate-700 overflow-hidden text-[10px] font-mono"
                >
                  {(['allow', 'ask', 'deny'] as PermissionRuleAction[]).map((act) => (
                    <button
                      key={act}
                      type="button"
                      disabled={savingRules}
                      onClick={() => void handleChangeRuleAction(rule.id, act)}
                      className={`px-1.5 py-0.5 transition-colors ${
                        rule.action === act
                          ? act === 'allow'
                            ? 'bg-emerald-600 text-white'
                            : act === 'ask'
                              ? 'bg-amber-600 text-white'
                              : 'bg-red-600 text-white'
                          : 'bg-white dark:bg-slate-900 text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {act}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  aria-label={`Удалить правило ${rule.pattern}`}
                  disabled={savingRules}
                  onClick={() => void handleDeleteRule(rule.id)}
                  className="p-1 text-slate-400 hover:text-red-500"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Add Custom Glob Rule */}
        <form onSubmit={(e) => void handleAddRule(e)} className="space-y-1.5">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newPattern}
              onChange={(e) => setNewPattern(e.target.value)}
              aria-label="Glob-шаблон правила разрешения"
              placeholder="Шаблон: npm test*, shell:cargo*, edit_file*"
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
            <select
              aria-label="Действие нового правила"
              value={newAction}
              onChange={(e) => setNewAction(e.target.value as PermissionRuleAction)}
              className="px-2 py-1.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              <option value="allow">allow</option>
              <option value="ask">ask</option>
              <option value="deny">deny</option>
            </select>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              aria-label="Описание правила"
              placeholder="Комментарий (необязательно)…"
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={savingRules || !newPattern.trim()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium whitespace-nowrap disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              Добавить правило
            </button>
          </div>
        </form>

        {/* Live Permission Tester */}
        <div className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5">
          <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
            Проверка команды по матрице
          </label>
          <input
            type="text"
            value={testTarget}
            onChange={(e) => setTestTarget(e.target.value)}
            placeholder="shell:git push origin main"
            className="w-full px-2 py-1 text-[11px] font-mono rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          />
          <div className="flex items-center gap-1.5 text-[11px]">
            {liveEval.decision === 'allow' ? (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            ) : (
              <ShieldAlert
                className={`w-3.5 h-3.5 shrink-0 ${
                  liveEval.decision === 'deny' ? 'text-red-500' : 'text-amber-500'
                }`}
              />
            )}
            <span className="font-mono font-semibold uppercase">{liveEval.decision}</span>
            <span className="text-slate-500 dark:text-slate-400 truncate">· {liveEval.reason}</span>
          </div>
        </div>
      </section>
    </div>
  );
};
