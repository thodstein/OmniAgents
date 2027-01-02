import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  CheckCircle2,
  Copy,
  ListChecks,
  Network,
  Pin,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost, apiPut } from '../../api/client';
import {
  DEFAULT_GUARDRAIL_CONFIG,
  type AgentBookmarkItem,
  type GuardrailEvaluation,
  type PromptTemplateItem,
  type SessionGuardrailConfig,
} from '../../engine/agent_power_features';
import type {
  SwarmQaVerificationReport,
  SwarmRunResult,
  SwarmTopology,
} from '../../engine/frankenstein_swarm';

type PowerSheetTab = 'templates' | 'search' | 'bookmarks' | 'guardrails';

interface SearchHit {
  sessionId: string;
  sessionTitle: string;
  coder: string;
  messageId: string;
  role: 'user' | 'agent' | 'system' | 'tool';
  snippet: string;
  ts?: string;
}

interface MobilePowerToolsSheetProps {
  open: boolean;
  initialTab?: PowerSheetTab;
  activeSessionId?: string;
  bookmarksVersion?: number;
  accentBg: string;
  onClose: () => void;
  onInsertTemplate: (body: string) => void;
  onJumpToSession: (sessionId: string) => void;
  onNotify: (msg: string) => void;
  onSessionsChanged?: () => Promise<void>;
}

const TEMPLATE_CATEGORIES: Array<{ id: 'all' | PromptTemplateItem['category']; label: string }> = [
  { id: 'all', label: 'Все' },
  { id: 'review', label: 'Ревью' },
  { id: 'security', label: 'Безопасность' },
  { id: 'refactor', label: 'Рефактор' },
  { id: 'testing', label: 'Тесты' },
  { id: 'debug', label: 'Дебаг' },
  { id: 'custom', label: 'Свои' },
];

export const MobilePowerToolsSheet: React.FC<MobilePowerToolsSheetProps> = ({
  open,
  initialTab = 'templates',
  activeSessionId,
  bookmarksVersion = 0,
  accentBg,
  onClose,
  onInsertTemplate,
  onJumpToSession,
  onNotify,
  onSessionsChanged,
}) => {
  const [tab, setTab] = useState<PowerSheetTab>(initialTab);
  const [templates, setTemplates] = useState<PromptTemplateItem[]>([]);
  const [tplCategory, setTplCategory] = useState<'all' | PromptTemplateItem['category']>('all');
  const [tplQuery, setTplQuery] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchRole, setSearchRole] = useState<'all' | 'user' | 'agent' | 'tool'>('all');
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searchBusy, setSearchBusy] = useState(false);

  const [bookmarks, setBookmarks] = useState<AgentBookmarkItem[]>([]);
  const [guardrailCfg, setGuardrailCfg] = useState<SessionGuardrailConfig>(DEFAULT_GUARDRAIL_CONFIG);
  const [guardrailEval, setGuardrailEval] = useState<GuardrailEvaluation | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  const loadTemplates = useCallback(async () => {
    try {
      const res = await apiGet<{ ok: boolean; templates: PromptTemplateItem[] }>('/api/agents/templates');
      setTemplates(res.templates ?? []);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  const loadBookmarks = useCallback(async () => {
    try {
      const res = await apiGet<{ ok: boolean; bookmarks: AgentBookmarkItem[] }>('/api/remote/bookmarks');
      setBookmarks(res.bookmarks ?? []);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  const loadGuardrails = useCallback(async () => {
    if (!activeSessionId) return;
    try {
      const res = await apiGet<{
        ok: boolean;
        config: SessionGuardrailConfig;
        evaluation: GuardrailEvaluation;
      }>(`/api/remote/sessions/${encodeURIComponent(activeSessionId)}/guardrails`);
      if (res.config) setGuardrailCfg(res.config);
      if (res.evaluation) setGuardrailEval(res.evaluation);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [activeSessionId]);

  useEffect(() => {
    if (!open) return;
    setErr(null);
    if (tab === 'templates') void loadTemplates();
    if (tab === 'bookmarks') void loadBookmarks();
    if (tab === 'guardrails') void loadGuardrails();
  }, [open, tab, bookmarksVersion, loadTemplates, loadBookmarks, loadGuardrails]);

  const filteredTemplates = useMemo(() => {
    const q = tplQuery.trim().toLowerCase();
    return [...templates]
      .filter((t) => (tplCategory === 'all' ? true : t.category === tplCategory))
      .filter((t) => !q || t.title.toLowerCase().includes(q) || t.body.toLowerCase().includes(q))
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }, [templates, tplCategory, tplQuery]);

  const handleRunSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearchBusy(true);
    setErr(null);
    try {
      const res = await apiGet<{ ok: boolean; count: number; hits: SearchHit[] }>(
        `/api/remote/search?q=${encodeURIComponent(q)}&role=${searchRole}&includeArchived=true`,
      );
      setSearchHits(res.hits ?? []);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSearchBusy(false);
    }
  };

  const handleDeleteBookmark = async (id: string) => {
    setBusy(true);
    try {
      const res = await apiDelete<{ ok: boolean; bookmarks: AgentBookmarkItem[] }>(
        `/api/remote/bookmarks/${encodeURIComponent(id)}`,
      );
      setBookmarks(res.bookmarks ?? []);
      onNotify('Закладка удалена.');
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveGuardrails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSessionId) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await apiPut<{
        ok: boolean;
        config: SessionGuardrailConfig;
        evaluation: GuardrailEvaluation;
      }>(`/api/remote/sessions/${encodeURIComponent(activeSessionId)}/guardrails`, { ...guardrailCfg });
      setGuardrailCfg(res.config);
      setGuardrailEval(res.evaluation);
      if (onSessionsChanged) await onSessionsChanged();
      onNotify('Лимиты активной сессии сохранены.');
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Инструменты управления агентами"
    >
      <div className="w-full sm:max-w-lg max-h-[86vh] rounded-t-2xl sm:rounded-2xl bg-[#0E131F] border border-slate-700 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Sparkles className="w-4 h-4 text-cyan-400" />
            <span>Инструменты+ (синхр. с Desktop)</span>
          </div>
          <button
            type="button"
            aria-label="Закрыть инструменты"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="shrink-0 px-3 py-2 border-b border-slate-800 grid grid-cols-4 gap-1 bg-[#0B0F17]">
          {(
            [
              { id: 'templates', label: 'Шаблоны', icon: Sparkles },
              { id: 'search', label: 'Поиск', icon: Search },
              { id: 'bookmarks', label: 'Закладки', icon: Bookmark },
              { id: 'guardrails', label: 'Лимиты', icon: ShieldCheck },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`py-1.5 px-1 rounded-lg text-[10px] font-medium flex flex-col items-center gap-0.5 transition-colors ${
                  active ? `${accentBg} text-white` : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 text-xs">
          {err && (
            <div className="px-3 py-2 rounded-lg bg-rose-950/50 border border-rose-800 text-rose-200 text-[11px]">
              {err}
            </div>
          )}

          {tab === 'templates' && (
            <div className="space-y-2.5">
              <input
                type="search"
                value={tplQuery}
                onChange={(e) => setTplQuery(e.target.value)}
                placeholder="Фильтр шаблонов..."
                className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-blue-500"
              />
              <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                {TEMPLATE_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setTplCategory(c.id)}
                    className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] border transition-colors ${
                      tplCategory === c.id
                        ? `${accentBg} border-transparent text-white`
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              {filteredTemplates.length === 0 ? (
                <div className="py-6 text-center text-slate-500 text-[11px]">Шаблоны не найдены.</div>
              ) : (
                <div className="space-y-2">
                  {filteredTemplates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-white inline-flex items-center gap-1 min-w-0 truncate">
                          {tpl.pinned && <Pin className="w-3 h-3 text-amber-400 shrink-0" />}
                          <span className="truncate">{tpl.title}</span>
                        </span>
                        <span className="shrink-0 px-1.5 py-0.5 rounded bg-slate-800 text-[9px] font-mono text-cyan-300">
                          {tpl.category}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 line-clamp-2 leading-snug">{tpl.body}</p>
                      <div className="flex items-center justify-between pt-0.5">
                        <span className="text-[10px] font-mono text-slate-500 truncate">
                          {tpl.sourceRepo ? tpl.sourceRepo : 'локальный'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onInsertTemplate(tpl.body);
                            onClose();
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold text-white ${accentBg}`}
                        >
                          Вставить в чат
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'search' && (
            <div className="space-y-2.5">
              <form onSubmit={(e) => void handleRunSearch(e)} className="flex gap-1.5">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Поиск по всем сессиям..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-blue-500"
                />
                <button
                  type="submit"
                  disabled={searchBusy || !searchQuery.trim()}
                  className={`shrink-0 px-3 py-2 rounded-lg text-xs font-semibold text-white ${accentBg} disabled:opacity-40`}
                >
                  {searchBusy ? '…' : 'Найти'}
                </button>
              </form>
              <div className="flex items-center gap-1">
                {(['all', 'user', 'agent', 'tool'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setSearchRole(r)}
                    className={`px-2 py-0.5 rounded border text-[10px] font-mono ${
                      searchRole === r
                        ? `${accentBg} border-transparent text-white`
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              {searchHits.length === 0 ? (
                <div className="py-6 text-center text-slate-500 text-[11px]">
                  Введите запрос и нажмите «Найти» для поиска по всем сессиям и архиву.
                </div>
              ) : (
                <div className="space-y-2">
                  {searchHits.map((hit) => (
                    <button
                      key={`${hit.sessionId}:${hit.messageId}`}
                      type="button"
                      onClick={() => {
                        onJumpToSession(hit.sessionId);
                        onClose();
                      }}
                      className="w-full text-left p-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-600 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                        <span className="text-cyan-300 truncate">{hit.sessionTitle}</span>
                        <span className="text-slate-400 shrink-0">{hit.role}</span>
                      </div>
                      <p className="text-[11px] text-slate-300 line-clamp-2">{hit.snippet}</p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'bookmarks' && (
            <div className="space-y-2">
              {bookmarks.length === 0 ? (
                <div className="py-6 text-center text-slate-500 text-[11px]">
                  Закладок пока нет. Нажмите иконку закладки на любом ответе агента.
                </div>
              ) : (
                bookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                      <span className="text-cyan-300 truncate">{bm.sessionTitle}</span>
                      <span className="px-1.5 py-0.5 rounded bg-amber-950/70 text-amber-300 shrink-0">
                        {bm.tag}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 line-clamp-3">{bm.snippet}</p>
                    {bm.note && <p className="text-[10px] text-emerald-300 italic">{bm.note}</p>}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          onJumpToSession(bm.sessionId);
                          onClose();
                        }}
                        className="text-[10px] text-sky-400 hover:underline"
                      >
                        Открыть сессию →
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label="Копировать закладку"
                          onClick={() => {
                            void navigator.clipboard.writeText(bm.snippet);
                            onNotify('Текст закладки скопирован.');
                          }}
                          className="p-1 rounded border border-slate-800 text-slate-400 hover:text-white"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label="Удалить закладку"
                          onClick={() => void handleDeleteBookmark(bm.id)}
                          className="p-1 rounded border border-slate-800 text-rose-400 hover:bg-rose-950/50"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'guardrails' && (
            <form onSubmit={(e) => void handleSaveGuardrails(e)} className="space-y-3">
              {!activeSessionId ? (
                <div className="py-4 text-center text-slate-500 text-[11px]">
                  Выберите активную сессию для настройки лимитов.
                </div>
              ) : (
                <>
                  {guardrailEval && (
                    <div className="space-y-1.5">
                      {guardrailEval.checks.map((c) => (
                        <div
                          key={c.metric}
                          className="p-2 rounded-lg bg-slate-950 border border-slate-800 space-y-1"
                        >
                          <div className="flex items-center justify-between text-[10px] font-mono">
                            <span className="text-slate-300">{c.label}</span>
                            <span
                              className={
                                c.status === 'triggered'
                                  ? 'text-rose-400'
                                  : c.status === 'warn'
                                    ? 'text-amber-400'
                                    : 'text-emerald-400'
                              }
                            >
                              {c.current}/{c.limit} ({c.pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div
                              className={
                                c.status === 'triggered'
                                  ? 'h-full bg-rose-500'
                                  : c.status === 'warn'
                                    ? 'h-full bg-amber-500'
                                    : 'h-full bg-emerald-500'
                              }
                              style={{ width: `${Math.min(100, c.pct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-400">Макс. сообщений</span>
                      <input
                        type="number"
                        min={5}
                        max={500}
                        value={guardrailCfg.maxMessages}
                        onChange={(e) =>
                          setGuardrailCfg((prev) => ({
                            ...prev,
                            maxMessages: Number(e.target.value) || 60,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-xs text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-400">Макс. токенов</span>
                      <input
                        type="number"
                        min={4000}
                        max={500000}
                        step={4000}
                        value={guardrailCfg.maxContextTokens}
                        onChange={(e) =>
                          setGuardrailCfg((prev) => ({
                            ...prev,
                            maxContextTokens: Number(e.target.value) || 80000,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-xs text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-400">Макс. pending Diff</span>
                      <input
                        type="number"
                        min={1}
                        max={50}
                        value={guardrailCfg.maxPendingDiffs}
                        onChange={(e) =>
                          setGuardrailCfg((prev) => ({
                            ...prev,
                            maxPendingDiffs: Number(e.target.value) || 5,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-xs text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-400">Порог тревоги (%)</span>
                      <input
                        type="number"
                        min={30}
                        max={99}
                        value={guardrailCfg.warnThresholdPct}
                        onChange={(e) =>
                          setGuardrailCfg((prev) => ({
                            ...prev,
                            warnThresholdPct: Number(e.target.value) || 75,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 font-mono text-xs text-white"
                      />
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className={`w-full py-2 rounded-lg text-xs font-semibold text-white ${accentBg} disabled:opacity-50`}
                  >
                    {busy ? 'Сохраняю...' : 'Сохранить лимиты сессии'}
                  </button>
                </>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

interface MobileSwarmQaCardProps {
  activeSessionId?: string;
  accentBg: string;
  onNotify: (msg: string) => void;
  onSessionsChanged: () => Promise<void>;
}

const SWARM_TOPOLOGY_LABELS: Array<{ id: SwarmTopology; label: string }> = [
  { id: 'handoff', label: 'Handoff' },
  { id: 'parallel_hive', label: 'Parallel Hive' },
  { id: 'writer_judge', label: 'Writer+Judge' },
  { id: 'hierarchical', label: 'Hierarchical' },
];

export const MobileSwarmQaCard: React.FC<MobileSwarmQaCardProps> = ({
  activeSessionId,
  accentBg,
  onNotify,
  onSessionsChanged,
}) => {
  const [topology, setTopology] = useState<SwarmTopology>('hierarchical');
  const [objective, setObjective] = useState('');
  const [swarmBusy, setSwarmBusy] = useState(false);
  const [lastSwarm, setLastSwarm] = useState<SwarmRunResult | null>(null);

  const [qaBusy, setQaBusy] = useState(false);
  const [lastQa, setLastQa] = useState<SwarmQaVerificationReport | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiGet<{ ok: boolean; runs: SwarmRunResult[] }>('/api/agents/swarm/runs')
      .then((res) => {
        if (active && res.runs?.length) setLastSwarm(res.runs[0]);
      })
      .catch(() => {});
    apiGet<{ ok: boolean; runs: SwarmQaVerificationReport[] }>('/api/agents/swarm/verify-runs')
      .then((res) => {
        if (active && res.runs?.length) setLastQa(res.runs[0]);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleRunSwarm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objective.trim() || swarmBusy) return;
    setSwarmBusy(true);
    setErr(null);
    try {
      const res = await apiPost<{ ok: boolean; run: SwarmRunResult }>('/api/agents/swarm/execute', {
        topology,
        objective: objective.trim(),
        maxHandoffs: 4,
      });
      setLastSwarm(res.run);
      onNotify(`Swarm завершён: согласие ${res.run.consensusScore}% (${res.run.steps.length} шагов).`);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSwarmBusy(false);
    }
  };

  const handleApplySwarmToTodo = async () => {
    if (!lastSwarm || !activeSessionId) return;
    setSwarmBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; addedCount: number }>(
        '/api/agents/swarm/apply-to-session',
        { runId: lastSwarm.runId, sessionId: activeSessionId },
      );
      await onSessionsChanged();
      onNotify(`Добавлено шагов Swarm в план: ${res.addedCount}.`);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSwarmBusy(false);
    }
  };

  const handleRunQa = async () => {
    if (qaBusy) return;
    setQaBusy(true);
    setErr(null);
    try {
      const res = await apiPost<{ ok: boolean; report: SwarmQaVerificationReport }>(
        '/api/agents/swarm/verify-app',
        { fullScan: true, runTypecheck: true, customPaths: ['/api/state'] },
      );
      setLastQa(res.report);
      onNotify(`QA-рой: ${res.report.overallVerdict} · ${res.report.scorePct}%`);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setQaBusy(false);
    }
  };

  const handleQaToTodos = async () => {
    if (!lastQa || !activeSessionId) return;
    setQaBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; addedCount: number }>(
        '/api/agents/swarm/qa-to-todos',
        { runId: lastQa.runId, sessionId: activeSessionId },
      );
      await onSessionsChanged();
      onNotify(`Находок QA-роя добавлено в TODO: ${res.addedCount}.`);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setQaBusy(false);
    }
  };

  return (
    <div className="p-3.5 rounded-xl bg-[#111827] border border-slate-800 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
          <Network className="w-4 h-4 text-cyan-400" />
          Swarm Mode (4 топологии) и QA-рой
        </span>
      </div>

      {err && (
        <div className="px-2.5 py-1.5 rounded-lg bg-rose-950/50 border border-rose-800 text-[11px] text-rose-200">
          {err}
        </div>
      )}

      {/* Swarm Runner */}
      <form onSubmit={(e) => void handleRunSwarm(e)} className="space-y-2">
        <div className="grid grid-cols-2 gap-1">
          {SWARM_TOPOLOGY_LABELS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTopology(item.id)}
              className={`py-1.5 px-2 rounded-lg text-[10px] font-medium border transition-colors ${
                topology === item.id
                  ? `${accentBg} border-transparent text-white`
                  : 'border-slate-700 bg-slate-950 text-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            placeholder="Цель для роя агентов..."
            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={swarmBusy || !objective.trim()}
            className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1 ${accentBg} disabled:opacity-40`}
          >
            <Play className="w-3 h-3" />
            {swarmBusy ? '…' : 'Пуск'}
          </button>
        </div>
      </form>

      {lastSwarm && (
        <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1.5 text-[11px]">
          <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
            <span className="text-cyan-300">{lastSwarm.topology}</span>
            <span className="text-emerald-400">
              {lastSwarm.steps.length} ш. · согласие {lastSwarm.consensusScore}%
            </span>
          </div>
          <p className="text-slate-300 line-clamp-2">{lastSwarm.objective}</p>
          {activeSessionId && (
            <button
              type="button"
              disabled={swarmBusy}
              onClick={() => void handleApplySwarmToTodo()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-medium text-white"
            >
              <ListChecks className="w-3 h-3 text-cyan-400" />
              В план TODO
            </button>
          )}
        </div>
      )}

      {/* QA Verification Swarm */}
      <div className="pt-2.5 border-t border-slate-800 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1.5">
            {lastQa?.overallVerdict === 'PASS' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
            )}
            QA-рой (HTTP + Red-Team + tsc)
          </span>
          <button
            type="button"
            disabled={qaBusy}
            onClick={() => void handleRunQa()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-[10px] font-semibold text-white disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${qaBusy ? 'animate-spin' : ''}`} />
            {qaBusy ? 'Проверка…' : 'Проверить'}
          </button>
        </div>

        {lastQa && (
          <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1.5">
            <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
              <span
                className={
                  lastQa.overallVerdict === 'PASS'
                    ? 'text-emerald-400 font-semibold'
                    : lastQa.overallVerdict === 'WARN'
                      ? 'text-amber-400 font-semibold'
                      : 'text-rose-400 font-semibold'
                }
              >
                {lastQa.overallVerdict} · {lastQa.scorePct}%
              </span>
              <span className="text-slate-400">
                находок: {lastQa.securityFindings.length}
                {lastQa.typecheck ? ` · tsc ${lastQa.typecheck.ok ? 'OK' : 'ERR'}` : ''}
              </span>
            </div>
            {lastQa.securityFindings.length > 0 && activeSessionId && (
              <button
                type="button"
                disabled={qaBusy}
                onClick={() => void handleQaToTodos()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-amber-900/60 border border-amber-700/70 text-[10px] font-medium text-amber-200 hover:bg-amber-800/60"
              >
                <ListChecks className="w-3 h-3" />
                Находки → TODO ({lastQa.securityFindings.length})
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
