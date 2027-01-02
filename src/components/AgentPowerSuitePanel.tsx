import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BarChart3,
  Bookmark,
  BookOpen,
  Download,
  GitCompare,
  Layers,
  Network,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost, apiPut } from '../api/client';
import {
  DEFAULT_GUARDRAIL_CONFIG,
  buildBookmarksMarkdown,
  buildSearchHitsMarkdown,
  renderTemplateWithVars,
  type AgentAnalyticsReport,
  type AgentBookmarkItem,
  type AgentSearchHit,
  type GuardrailEvaluation,
  type PromptTemplateItem,
  type SessionComparisonResult,
  type SessionGuardrailConfig,
} from '../engine/agent_power_features';
import {
  GitHubPromptImporterBar,
  QaSwarmTab,
  SwarmModeTab,
} from './AgentSwarmQaTabs';

export type PowerPanelSection =
  | 'search'
  | 'templates'
  | 'swarm'
  | 'qa_swarm'
  | 'analytics'
  | 'compare'
  | 'guardrails'
  | 'bookmarks';

interface SessionSummary {
  id: string;
  title: string;
  coder: string;
  archived?: boolean;
}

interface Props {
  open: boolean;
  initialSection?: PowerPanelSection;
  sessions: SessionSummary[];
  activeSessionId: string | null;
  onClose: () => void;
  onSelectSession: (sessionId: string) => void;
  onInsertPrompt: (text: string, sendNow: boolean) => void;
  onCompactActive: () => void;
  onRefreshSessions: () => Promise<void>;
  onNotify: (msg: string) => void;
  bookmarksVersion?: number;
}

const SECTION_TABS: Array<{ id: PowerPanelSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'search', label: 'Поиск', icon: Search },
  { id: 'templates', label: 'Шаблоны', icon: BookOpen },
  { id: 'swarm', label: 'Рой / Swarm', icon: Network },
  { id: 'qa_swarm', label: 'QA-рой', icon: ShieldCheck },
  { id: 'analytics', label: 'Аналитика', icon: BarChart3 },
  { id: 'compare', label: 'Сравнение', icon: GitCompare },
  { id: 'guardrails', label: 'Лимиты', icon: ShieldAlert },
  { id: 'bookmarks', label: 'Закладки', icon: Bookmark },
];

const CATEGORIES: Array<'all' | PromptTemplateItem['category']> = [
  'all',
  'review',
  'security',
  'testing',
  'refactor',
  'debug',
  'custom',
];

function downloadText(content: string, fileName: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export const AgentPowerSuitePanel: React.FC<Props> = ({
  open,
  initialSection = 'search',
  sessions,
  activeSessionId,
  onClose,
  onSelectSession,
  onInsertPrompt,
  onCompactActive,
  onRefreshSessions,
  onNotify,
  bookmarksVersion = 0,
}) => {
  const [section, setSection] = useState<PowerPanelSection>(() => {
    try {
      const saved = window.localStorage.getItem('omni_power_suite_tab') as PowerPanelSection | null;
      if (saved && SECTION_TABS.some((t) => t.id === saved)) return saved;
    } catch {
      // ignore storage errors
    }
    return initialSection;
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // 1. Cross-Session Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchRole, setSearchRole] = useState<'all' | 'user' | 'agent' | 'system' | 'tool'>('all');
  const [includeArchived, setIncludeArchived] = useState(true);
  const [searchHits, setSearchHits] = useState<AgentSearchHit[]>([]);
  const [searchCount, setSearchCount] = useState<number | null>(null);

  // 2. Prompt Templates (filter, pin, edit, JSON pack import/export)
  const [templates, setTemplates] = useState<PromptTemplateItem[]>([]);
  const [selectedTplId, setSelectedTplId] = useState<string>('');
  const [tplFilterCat, setTplFilterCat] = useState<'all' | PromptTemplateItem['category']>('all');
  const [tplFilterQuery, setTplFilterQuery] = useState('');
  const [tplVarValues, setTplVarValues] = useState<Record<string, string>>({});
  const [addingTpl, setAddingTpl] = useState(false);
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [newTplTitle, setNewTplTitle] = useState('');
  const [newTplCat, setNewTplCat] = useState<PromptTemplateItem['category']>('custom');
  const [newTplBody, setNewTplBody] = useState('');
  const importFileRef = useRef<HTMLInputElement | null>(null);

  // 3. Analytics
  const [analytics, setAnalytics] = useState<AgentAnalyticsReport | null>(null);

  // 4. Compare
  const [compareA, setCompareA] = useState(activeSessionId || sessions[0]?.id || '');
  const [compareB, setCompareB] = useState(
    sessions.find((s) => s.id !== (activeSessionId || sessions[0]?.id))?.id || sessions[0]?.id || '',
  );
  const [comparison, setComparison] = useState<SessionComparisonResult | null>(null);

  // 5. Guardrails
  const [guardrailCfg, setGuardrailCfg] = useState<SessionGuardrailConfig>(DEFAULT_GUARDRAIL_CONFIG);
  const [guardrailEval, setGuardrailEval] = useState<GuardrailEvaluation | null>(null);

  // 6. Bookmarks
  const [bookmarks, setBookmarks] = useState<AgentBookmarkItem[]>([]);
  const [bookmarkTagFilter, setBookmarkTagFilter] = useState<'all' | AgentBookmarkItem['tag']>('all');
  const [editingBmId, setEditingBmId] = useState<string | null>(null);
  const [editBmNote, setEditBmNote] = useState('');
  const [editBmTag, setEditBmTag] = useState<AgentBookmarkItem['tag']>('important');

  const switchSection = (next: PowerPanelSection) => {
    setErr(null);
    setSection(next);
    try {
      window.localStorage.setItem('omni_power_suite_tab', next);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (open && initialSection && SECTION_TABS.some((t) => t.id === initialSection)) {
      setSection(initialSection);
    }
  }, [open, initialSection]);

  useEffect(() => {
    if (sessions.length === 0) return;
    const validIds = new Set(sessions.map((s) => s.id));
    const nextA =
      compareA && validIds.has(compareA)
        ? compareA
        : activeSessionId && validIds.has(activeSessionId)
          ? activeSessionId
          : sessions[0].id;
    if (nextA !== compareA) setCompareA(nextA);
    if (!compareB || !validIds.has(compareB) || (sessions.length > 1 && compareB === nextA)) {
      const other = sessions.find((s) => s.id !== nextA);
      setCompareB(other ? other.id : sessions[0].id);
    }
  }, [activeSessionId, compareA, compareB, sessions]);

  const loadTemplates = useCallback(async () => {
    try {
      const res = await apiGet<{ ok: boolean; templates: PromptTemplateItem[] }>('/api/agents/templates');
      setTemplates(res.templates ?? []);
      setSelectedTplId((prev) => prev || res.templates?.[0]?.id || '');
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  const loadAnalytics = useCallback(async () => {
    try {
      const res = await apiGet<{ ok: boolean; analytics: AgentAnalyticsReport }>('/api/agents/analytics');
      setAnalytics(res.analytics);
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
      setGuardrailCfg(res.config);
      setGuardrailEval(res.evaluation);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, [activeSessionId]);

  const loadBookmarks = useCallback(async () => {
    try {
      const res = await apiGet<{ ok: boolean; bookmarks: AgentBookmarkItem[] }>('/api/remote/bookmarks');
      setBookmarks(res.bookmarks ?? []);
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    if (section === 'templates') void loadTemplates();
    if (section === 'analytics') void loadAnalytics();
    if (section === 'guardrails') void loadGuardrails();
    if (section === 'bookmarks') void loadBookmarks();
  }, [open, section, bookmarksVersion, loadTemplates, loadAnalytics, loadGuardrails, loadBookmarks]);

  const visibleTemplates = useMemo(() => {
    const q = tplFilterQuery.trim().toLowerCase();
    return [...templates]
      .filter((t) => (tplFilterCat === 'all' || t.category === tplFilterCat))
      .filter((t) => !q || `${t.title} ${t.body} ${t.sourceRepo ?? ''}`.toLowerCase().includes(q))
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }, [templates, tplFilterCat, tplFilterQuery]);

  const selectedTpl = useMemo(
    () => visibleTemplates.find((t) => t.id === selectedTplId) ?? visibleTemplates[0] ?? null,
    [visibleTemplates, selectedTplId],
  );

  const renderedTplPreview = useMemo(
    () => (selectedTpl ? renderTemplateWithVars(selectedTpl.body, tplVarValues) : ''),
    [selectedTpl, tplVarValues],
  );

  const handleRunSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await apiGet<{ ok: boolean; count: number; hits: AgentSearchHit[] }>(
        `/api/remote/search?q=${encodeURIComponent(q)}&role=${searchRole}&includeArchived=${includeArchived}`,
      );
      setSearchHits(res.hits ?? []);
      setSearchCount(res.count ?? 0);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTemplateForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTplTitle.trim() || !newTplBody.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      if (editingTplId) {
        const res = await apiPut<{ ok: boolean; template: PromptTemplateItem; templates: PromptTemplateItem[] }>(
          `/api/agents/templates/${encodeURIComponent(editingTplId)}`,
          { title: newTplTitle.trim(), category: newTplCat, body: newTplBody.trim() },
        );
        setTemplates(res.templates);
        setSelectedTplId(res.template.id);
        setEditingTplId(null);
        onNotify(`Шаблон «${res.template.title}» обновлён.`);
      } else {
        const res = await apiPost<{ ok: boolean; template: PromptTemplateItem; templates: PromptTemplateItem[] }>(
          '/api/agents/templates',
          { title: newTplTitle.trim(), category: newTplCat, body: newTplBody.trim() },
        );
        setTemplates(res.templates);
        setSelectedTplId(res.template.id);
        onNotify(`Шаблон «${res.template.title}» сохранён.`);
      }
      setNewTplTitle('');
      setNewTplBody('');
      setAddingTpl(false);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePinTemplate = async (t: PromptTemplateItem) => {
    try {
      const res = await apiPut<{ ok: boolean; templates: PromptTemplateItem[] }>(
        `/api/agents/templates/${encodeURIComponent(t.id)}`,
        { pinned: !t.pinned },
      );
      setTemplates(res.templates);
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    setBusy(true);
    try {
      const res = await apiDelete<{ ok: boolean; templates: PromptTemplateItem[] }>(`/api/agents/templates/${encodeURIComponent(id)}`);
      setTemplates(res.templates);
      if (selectedTplId === id) setSelectedTplId(res.templates[0]?.id ?? '');
      onNotify('Шаблон удалён.');
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleImportTemplatesJson = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      const jsonText = await file.text();
      const res = await apiPost<{ ok: boolean; addedCount: number; templates: PromptTemplateItem[] }>(
        '/api/agents/templates/import-json',
        { jsonText },
      );
      setTemplates(res.templates);
      onNotify(`Импортировано из JSON-пакета: ${res.addedCount}.`);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
      if (importFileRef.current) importFileRef.current.value = '';
    }
  };

  const handleRunCompare = async () => {
    if (!compareA || !compareB) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await apiPost<{ ok: boolean; comparison: SessionComparisonResult }>(
        '/api/agents/compare-sessions',
        { sessionAId: compareA, sessionBId: compareB },
      );
      setComparison(res.comparison);
    } catch (e2) {
      setErr((e2 as Error).message);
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
      onNotify('Лимиты безопасности сессии сохранены.');
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBookmarkEdit = async (id: string) => {
    try {
      const res = await apiPut<{ ok: boolean; bookmarks: AgentBookmarkItem[] }>(
        `/api/remote/bookmarks/${encodeURIComponent(id)}`,
        { note: editBmNote, tag: editBmTag },
      );
      setBookmarks(res.bookmarks ?? []);
      setEditingBmId(null);
      onNotify('Закладка обновлена.');
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  };

  const handleDeleteBookmark = async (id: string) => {
    try {
      const res = await apiDelete<{ ok: boolean; bookmarks: AgentBookmarkItem[] }>(`/api/remote/bookmarks/${encodeURIComponent(id)}`);
      setBookmarks(res.bookmarks ?? []);
      onNotify('Закладка удалена.');
    } catch (e2) {
      setErr((e2 as Error).message);
    }
  };

  const handleBatch = async (action: 'compact_heavy' | 'archive_done' | 'export_bundle') => {
    setBusy(true);
    setErr(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        message?: string;
        count?: number;
        snapshots?: unknown[];
      }>('/api/agents/batch-action', { action });
      if (action === 'export_bundle' && res.snapshots) {
        downloadText(
          JSON.stringify(res, null, 2),
          `omni-agents-bundle-${res.count ?? res.snapshots.length}.json`,
          'application/json',
        );
        onNotify(`Экспортирован пакет из ${res.count ?? res.snapshots.length} сессий.`);
      } else {
        onNotify(res.message || 'Массовая операция выполнена.');
        await onRefreshSessions();
        if (section === 'analytics') void loadAnalytics();
      }
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleExportAnalytics = (fmt: 'json' | 'csv') => {
    if (!analytics) return;
    if (fmt === 'json') {
      downloadText(JSON.stringify(analytics, null, 2), 'omni-agents-analytics.json', 'application/json');
    } else {
      const header = ['coder', 'sessions', 'messages', 'agentMessages', 'estTokens', 'appliedDiffs', 'pendingDiffs', 'todosDone', 'todosTotal'].join(',');
      const rows = analytics.byCoder.map((c) =>
        [c.coder, c.sessions, c.messages, c.agentMessages, c.estTokens, c.appliedDiffs, c.pendingDiffs, c.todosDone, c.todosTotal].join(','),
      );
      downloadText([header, ...rows].join('\n'), 'omni-agents-analytics.csv', 'text/csv;charset=utf-8');
    }
    onNotify(`Отчёт выгружен: omni-agents-analytics.${fmt}`);
  };

  if (!open) return null;

  const filteredBookmarks = bookmarks.filter((b) => bookmarkTagFilter === 'all' || b.tag === bookmarkTagFilter);

  return (
    <div className="p-4 rounded-xl bg-white dark:bg-[#111827] border border-cyan-500/40 space-y-3">
      {/* Header + Section Switcher + Batch Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Расширенные инструменты управления агентами">
          {SECTION_TABS.map((t) => {
            const Icon = t.icon;
            const active = section === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => switchSection(t.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleBatch('compact_heavy')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:border-blue-500 disabled:opacity-40 whitespace-nowrap"
          >
            <Layers className="w-3 h-3" /> Сжать тяжёлые
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleBatch('archive_done')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:border-amber-500 disabled:opacity-40 whitespace-nowrap"
          >
            <Archive className="w-3 h-3" /> Архив готовых
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleBatch('export_bundle')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:border-emerald-500 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3 h-3" /> Бэкап JSON
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть панель расширенных инструментов"
            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {err && (
        <div className="p-2 rounded bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-800 text-xs text-rose-600 dark:text-rose-300">
          {err}
        </div>
      )}

      {/* 1. Cross-Session Search */}
      {section === 'search' && (
        <div className="space-y-3 text-xs">
          <form onSubmit={(e) => void handleRunSearch(e)} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по всем сессиям (сообщения, TODO, diff)..."
              className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
            />
            <select
              aria-label="Фильтр по роли"
              value={searchRole}
              onChange={(e) => setSearchRole(e.target.value as typeof searchRole)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
            >
              <option value="all">Все роли</option>
              <option value="user">Пользователь</option>
              <option value="agent">Агент</option>
              <option value="tool">Tool</option>
              <option value="system">Система</option>
            </select>
            <label className="inline-flex items-center gap-1.5 px-2 text-slate-600 dark:text-slate-300">
              <input type="checkbox" checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} />
              Архивные
            </label>
            <button
              type="submit"
              disabled={busy || !searchQuery.trim()}
              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium disabled:opacity-40"
            >
              Найти
            </button>
          </form>
          {searchCount !== null && (
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
              <span>Найдено совпадений: {searchCount}</span>
              {searchHits.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    downloadText(buildSearchHitsMarkdown(searchQuery, searchHits), 'agent-search-results.md', 'text/markdown;charset=utf-8');
                    onNotify('Результаты поиска выгружены в MD.');
                  }}
                  className="inline-flex items-center gap-1 hover:text-blue-500"
                >
                  <Download className="w-3 h-3" /> Экспорт MD
                </button>
              )}
            </div>
          )}
          <div className="space-y-1.5 max-h-64 overflow-y-auto">
            {searchHits.map((h) => (
              <button
                key={`${h.sessionId}-${h.kind}-${h.itemId}`}
                type="button"
                onClick={() => onSelectSession(h.sessionId)}
                className="w-full text-left p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 hover:border-blue-500 space-y-1"
              >
                <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-slate-500">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{h.sessionTitle} ({h.coder})</span>
                  <span>{h.kind}{h.role ? ` · ${h.role}` : ''}</span>
                </div>
                <p className="text-slate-600 dark:text-slate-300 break-words">{h.snippet}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 2. Prompt Templates + Live GitHub Importer + Filter/Edit/Pin/JSON Pack */}
      {section === 'templates' && (
        <div className="space-y-3 text-xs">
          <GitHubPromptImporterBar
            onImported={(nextTemplates) => {
              setTemplates(nextTemplates);
              if (nextTemplates[0]) setSelectedTplId(nextTemplates[0].id);
            }}
            onNotify={onNotify}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setTplFilterCat(cat)}
                  className={`px-2 py-0.5 rounded border text-[10px] font-mono ${
                    tplFilterCat === cat
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                value={tplFilterQuery}
                onChange={(e) => setTplFilterQuery(e.target.value)}
                placeholder="Фильтр шаблонов..."
                className="px-2 py-1 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-[11px] w-40"
              />
              <button
                type="button"
                onClick={() => {
                  downloadText(JSON.stringify({ templates }, null, 2), 'omni-prompt-templates.json', 'application/json');
                  onNotify('Библиотека шаблонов выгружена в JSON.');
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px]"
              >
                <Download className="w-3 h-3" /> JSON
              </button>
              <button
                type="button"
                onClick={() => importFileRef.current?.click()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px]"
              >
                <Upload className="w-3 h-3" /> Импорт
              </button>
              <input
                ref={importFileRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => void handleImportTemplatesJson(e.target.files?.[0])}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  Библиотека ({visibleTemplates.length}/{templates.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEditingTplId(null);
                    setNewTplTitle('');
                    setNewTplBody('');
                    setNewTplCat('custom');
                    setAddingTpl((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-medium"
                >
                  <Plus className="w-3 h-3" /> Новый
                </button>
              </div>
              {addingTpl && (
                <form onSubmit={(e) => void handleSaveTemplateForm(e)} className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 space-y-2">
                  <input
                    type="text"
                    value={newTplTitle}
                    onChange={(e) => setNewTplTitle(e.target.value)}
                    placeholder="Название шаблона"
                    className="w-full px-2 py-1 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                  />
                  <select
                    value={newTplCat}
                    onChange={(e) => setNewTplCat(e.target.value as PromptTemplateItem['category'])}
                    className="w-full px-2 py-1 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                  >
                    {CATEGORIES.filter((c) => c !== 'all').map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                  <textarea
                    rows={3}
                    value={newTplBody}
                    onChange={(e) => setNewTplBody(e.target.value)}
                    placeholder="Текст с переменными {{file}}, {{goal}}..."
                    className="w-full px-2 py-1 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700"
                  />
                  <div className="flex gap-2">
                    <button type="submit" disabled={busy} className="px-3 py-1 rounded bg-emerald-600 text-white font-medium">
                      {editingTplId ? 'Сохранить изменения' : 'Сохранить'}
                    </button>
                    <button type="button" onClick={() => { setAddingTpl(false); setEditingTplId(null); }} className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700">
                      Отмена
                    </button>
                  </div>
                </form>
              )}
              <div className="space-y-1 max-h-64 overflow-y-auto">
                {visibleTemplates.map((t) => (
                  <div
                    key={t.id}
                    className={`flex items-center justify-between gap-1 p-2 rounded-lg border ${
                      selectedTpl?.id === t.id
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedTplId(t.id);
                        setTplVarValues({});
                      }}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {t.pinned ? '★ ' : ''}{t.title}
                      </div>
                      <div className="text-[10px] font-mono text-slate-500 truncate">
                        {t.category}{t.sourceRepo ? ` · ${t.sourceRepo}` : ''}
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={t.pinned ? 'Открепить шаблон' : 'Закрепить шаблон'}
                      onClick={() => void handleTogglePinTemplate(t)}
                      className={`p-1 ${t.pinned ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'}`}
                    >
                      <Pin className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Редактировать шаблон ${t.title}`}
                      onClick={() => {
                        setEditingTplId(t.id);
                        setNewTplTitle(t.title);
                        setNewTplCat(t.category);
                        setNewTplBody(t.body);
                        setAddingTpl(true);
                      }}
                      className="p-1 text-slate-400 hover:text-blue-500"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    {!t.isDefault && (
                      <button
                        type="button"
                        aria-label={`Удалить шаблон ${t.title}`}
                        onClick={() => void handleDeleteTemplate(t.id)}
                        className="p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="md:col-span-7 space-y-2.5">
              {selectedTpl && (
                <>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{selectedTpl.title}</div>
                  {selectedTpl.variables.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {selectedTpl.variables.map((v) => (
                        <input
                          key={v}
                          type="text"
                          value={tplVarValues[v] ?? ''}
                          onChange={(e) => setTplVarValues((prev) => ({ ...prev, [v]: e.target.value }))}
                          placeholder={`Значение для {{${v}}}`}
                          className="px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 font-mono text-[11px]"
                        />
                      ))}
                    </div>
                  )}
                  <pre className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 whitespace-pre-wrap break-words font-mono text-[11px] max-h-48 overflow-y-auto text-slate-700 dark:text-slate-300">
                    {renderedTplPreview}
                  </pre>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onInsertPrompt(renderedTplPreview, false)}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium"
                    >
                      Вставить в промпт
                    </button>
                    <button
                      type="button"
                      onClick={() => onInsertPrompt(renderedTplPreview, true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
                    >
                      <Send className="w-3.5 h-3.5" /> Отправить сразу
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. Frankenstein Swarm Mode */}
      {section === 'swarm' && (
        <SwarmModeTab
          sessions={sessions}
          activeSessionId={activeSessionId}
          onInsertPrompt={onInsertPrompt}
          onRefreshSessions={onRefreshSessions}
          onNotify={onNotify}
        />
      )}

      {/* 4. Frankenstein QA App Verification Swarm */}
      {section === 'qa_swarm' && (
        <QaSwarmTab
          activeSessionId={activeSessionId}
          onRefreshSessions={onRefreshSessions}
          onNotify={onNotify}
        />
      )}

      {/* 5. Agent Analytics */}
      {section === 'analytics' && (
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-800 dark:text-slate-200">Живая аналитика и KPI агентов</span>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => void loadAnalytics()} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700">
                <RefreshCw className="w-3 h-3" /> Обновить
              </button>
              <button type="button" disabled={!analytics} onClick={() => handleExportAnalytics('csv')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40">
                <Download className="w-3 h-3" /> CSV
              </button>
              <button type="button" disabled={!analytics} onClick={() => handleExportAnalytics('json')} className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40">
                <Download className="w-3 h-3" /> JSON
              </button>
            </div>
          </div>
          {analytics && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 uppercase">Сессий (актив/архив)</div>
                  <div className="text-base font-bold font-mono">{analytics.activeSessions} / {analytics.archivedSessions}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 uppercase">Токены (оценка)</div>
                  <div className="text-base font-bold font-mono text-blue-500">{analytics.totalEstTokens.toLocaleString('ru-RU')}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 uppercase">Принято Diff</div>
                  <div className="text-base font-bold font-mono text-emerald-500">{analytics.diffAcceptRatePct}% ({analytics.diffsApplied}/{analytics.diffsApplied + analytics.diffsRejected})</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 uppercase">Выполнено TODO</div>
                  <div className="text-base font-bold font-mono text-purple-500">{analytics.todoCompletionPct}% ({analytics.todosDone}/{analytics.todosTotal})</div>
                </div>
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-[11px] font-mono">
                  <thead className="bg-slate-100 dark:bg-slate-900 text-slate-500">
                    <tr>
                      <th className="px-3 py-1.5 text-left">Кодер</th>
                      <th className="px-3 py-1.5 text-right">Сессий</th>
                      <th className="px-3 py-1.5 text-right">Сообщений</th>
                      <th className="px-3 py-1.5 text-right">Токены</th>
                      <th className="px-3 py-1.5 text-right">Diff (прин/ожид)</th>
                      <th className="px-3 py-1.5 text-right">TODO</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {analytics.byCoder.map((c) => (
                      <tr key={c.coder}>
                        <td className="px-3 py-1.5 font-semibold text-slate-800 dark:text-slate-200">{c.coder}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{c.sessions}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{c.messages}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums text-blue-500">{c.estTokens.toLocaleString('ru-RU')}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{c.appliedDiffs}/{c.pendingDiffs}</td>
                        <td className="px-3 py-1.5 text-right tabular-nums">{c.todosDone}/{c.todosTotal}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* 6. Side-by-Side Session Comparator */}
      {section === 'compare' && (
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Сессия A для сравнения" value={compareA} onChange={(e) => setCompareA(e.target.value)} className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700">
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>{s.title} ({s.coder})</option>
              ))}
            </select>
            <select aria-label="Сессия B для сравнения" value={compareB} onChange={(e) => setCompareB(e.target.value)} className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700">
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>{s.title} ({s.coder})</option>
              ))}
            </select>
            <button type="button" disabled={busy || !compareA || !compareB} onClick={() => void handleRunCompare()} className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-medium disabled:opacity-40">
              {busy ? 'Сравнение…' : 'Сравнить ответы'}
            </button>
          </div>
          {comparison && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] p-2 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                <span>Сходство Jaccard: <strong>{comparison.jaccardSimilarityPct}%</strong> · общих строк: {comparison.commonLinesCount}</span>
                <span className="text-slate-500">blake3:{comparison.blake3.slice(0, 10)}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono text-[11px]">
                <pre className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 whitespace-pre-wrap break-words max-h-56 overflow-y-auto">
                  {comparison.textA || '— нет ответа агента в сессии A —'}
                </pre>
                <pre className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 whitespace-pre-wrap break-words max-h-56 overflow-y-auto">
                  {comparison.textB || '— нет ответа агента в сессии B —'}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 7. Session Guardrails */}
      {section === 'guardrails' && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          <form onSubmit={(e) => void handleSaveGuardrails(e)} className="md:col-span-5 space-y-2 p-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
            <div className="font-semibold text-slate-800 dark:text-slate-200">Лимиты активной сессии</div>
            <label className="block space-y-0.5">
              <span className="text-[11px] text-slate-500">Макс. сообщений</span>
              <input type="number" min={5} max={500} value={guardrailCfg.maxMessages} onChange={(e) => setGuardrailCfg((c) => ({ ...c, maxMessages: Number(e.target.value) || 60 }))} className="w-full px-2 py-1 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 font-mono" />
            </label>
            <label className="block space-y-0.5">
              <span className="text-[11px] text-slate-500">Макс. токенов контекста</span>
              <input type="number" min={2000} max={1000000} step={1000} value={guardrailCfg.maxContextTokens} onChange={(e) => setGuardrailCfg((c) => ({ ...c, maxContextTokens: Number(e.target.value) || 80000 }))} className="w-full px-2 py-1 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 font-mono" />
            </label>
            <label className="block space-y-0.5">
              <span className="text-[11px] text-slate-500">Макс. ожидающих Diff</span>
              <input type="number" min={1} max={50} value={guardrailCfg.maxPendingDiffs} onChange={(e) => setGuardrailCfg((c) => ({ ...c, maxPendingDiffs: Number(e.target.value) || 5 }))} className="w-full px-2 py-1 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 font-mono" />
            </label>
            <div className="flex gap-2 pt-1">
              <button type="submit" disabled={busy} className="flex-1 px-2.5 py-1.5 rounded bg-blue-600 text-white font-medium">
                Сохранить лимиты
              </button>
              <button type="button" onClick={onCompactActive} className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-medium">
                Сжать
              </button>
            </div>
          </form>
          <div className="md:col-span-7 space-y-2">
            {guardrailEval?.checks.map((ck) => (
              <div key={ck.metric} className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{ck.label}</span>
                  <span className={ck.status === 'triggered' ? 'text-rose-500 font-bold' : ck.status === 'warn' ? 'text-amber-500 font-bold' : 'text-emerald-500'}>
                    {ck.current} / {ck.limit} ({ck.pct}%)
                  </span>
                </div>
                <div className="h-1.5 rounded bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div className={`h-full ${ck.status === 'triggered' ? 'bg-rose-500' : ck.status === 'warn' ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, ck.pct)}%` }} />
                </div>
                <div className="text-[11px] text-slate-500">{ck.remediation}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 8. Bookmarks with Edit Note/Tag + Markdown Export */}
      {section === 'bookmarks' && (
        <div className="space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'important', 'decision', 'bug', 'snippet'] as const).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setBookmarkTagFilter(tag)}
                  className={`px-2.5 py-1 rounded border text-[11px] font-medium ${
                    bookmarkTagFilter === tag
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tag === 'all' ? 'Все' : tag}
                </button>
              ))}
            </div>
            {bookmarks.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  downloadText(buildBookmarksMarkdown(filteredBookmarks), 'agent-bookmarks.md', 'text/markdown;charset=utf-8');
                  onNotify('Закладки выгружены в agent-bookmarks.md.');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px]"
              >
                <Download className="w-3 h-3" /> Экспорт MD
              </button>
            )}
          </div>
          {filteredBookmarks.length === 0 ? (
            <p className="text-slate-500 py-3">Закладок пока нет — нажмите «Закладка» под любым сообщением в чате.</p>
          ) : (
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {filteredBookmarks.map((b) => (
                <div key={b.id} className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <button type="button" onClick={() => onSelectSession(b.sessionId)} className="text-left flex-1 min-w-0 space-y-1">
                      <div className="font-mono text-[10px] text-slate-500">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{b.sessionTitle}</span> · {b.tag} · {b.coder}
                      </div>
                      {b.note && <div className="text-[11px] text-amber-600 dark:text-amber-400">{b.note}</div>}
                      <p className="text-slate-600 dark:text-slate-300 break-words">{b.snippet}</p>
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Редактировать закладку"
                        onClick={() => {
                          setEditingBmId(editingBmId === b.id ? null : b.id);
                          setEditBmNote(b.note || '');
                          setEditBmTag(b.tag);
                        }}
                        className="p-1 text-slate-400 hover:text-blue-500"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Удалить закладку"
                        onClick={() => void handleDeleteBookmark(b.id)}
                        className="p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {editingBmId === b.id && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200 dark:border-slate-800">
                      <select
                        value={editBmTag}
                        onChange={(e) => setEditBmTag(e.target.value as AgentBookmarkItem['tag'])}
                        className="px-2 py-1 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-[11px]"
                      >
                        <option value="important">important</option>
                        <option value="decision">decision</option>
                        <option value="bug">bug</option>
                        <option value="snippet">snippet</option>
                      </select>
                      <input
                        type="text"
                        value={editBmNote}
                        onChange={(e) => setEditBmNote(e.target.value)}
                        placeholder="Заметка к закладке..."
                        className="flex-1 min-w-[160px] px-2 py-1 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-[11px]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveBookmarkEdit(b.id)}
                        className="px-2.5 py-1 rounded bg-blue-600 text-white text-[11px] font-medium"
                      >
                        Сохранить
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
