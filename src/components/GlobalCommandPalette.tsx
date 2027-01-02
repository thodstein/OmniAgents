import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Blocks, Bot, Command, Search, Sparkles, Terminal, X, Zap } from 'lucide-react';
import { apiGet, apiPost, type OmniAppState } from '../api/client';

export interface CommandPaletteAction {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  keywords: string;
  keepOpen?: boolean;
  onExecute: () => void | Promise<void>;
}

interface LiveSessionLite {
  id: string;
  title: string;
  coder: string;
  executionMode: string;
  status: string;
  pinned?: boolean;
  archived?: boolean;
  parentSessionId?: string | null;
  subagentRole?: string | null;
  autoAccept?: boolean;
}

interface Props {
  open: boolean;
  onClose: () => void;
  state: OmniAppState | null;
  navItems: Array<{ id: string; label: string; breadcrumb: string }>;
  onNavigateTab: (tab: string) => void;
  onOpenAgentsTab?: (sessionId?: string) => void;
  onOpenMobileClient?: (persona: 'antigravity_mobile' | 'opencode_mobile') => void;
  onOpenOrchestratorWithPrompt: (prompt: string) => void;
  onOpenDiskInspector?: (dir?: string) => void;
  onRefreshState?: () => Promise<void>;
  onToggleTheme: () => void;
  onOpenOmniDoctor?: () => void;
}

export const GlobalCommandPalette: React.FC<Props> = ({
  open,
  onClose,
  state,
  navItems,
  onNavigateTab,
  onOpenAgentsTab,
  onOpenMobileClient,
  onOpenOrchestratorWithPrompt,
  onOpenDiskInspector,
  onRefreshState,
  onToggleTheme,
  onOpenOmniDoctor,
}) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const [liveSessions, setLiveSessions] = useState<LiveSessionLite[]>([]);
  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setActionStatus(null);
      setTimeout(() => inputRef.current?.focus(), 20);
      void apiGet<{ sessions?: LiveSessionLite[] }>('/api/remote/sessions')
        .then((res) => {
          if (Array.isArray(res.sessions)) setLiveSessions(res.sessions.slice(0, 8));
        })
        .catch(() => {
          // ignore transient fetch errors
        });
    }
  }, [open]);

  const actions = useMemo<CommandPaletteAction[]>(() => {
    const items: CommandPaletteAction[] = [];

    // 00. OmniDoctor Diagnostics, Auto-Repair & System Backup
    items.push(
      {
        id: 'op-omni-doctor',
        group: 'Диагностика и Здоровье',
        title: 'OmniDoctor: Полная диагностика системы (8 наборов)',
        subtitle: 'Проверить Node.js, память, 5-OS эмуляторы, DCG шлюз, CAS BLAKE3 и целостность',
        keywords: 'doctor доктор диагностика здоровье health repair авто-починка проверка',
        onExecute: () => {
          if (onOpenOmniDoctor) onOpenOmniDoctor();
          else onNavigateTab('releases');
        },
      },
      {
        id: 'op-omni-doctor-repair',
        group: 'Диагностика и Здоровье',
        title: 'OmniDoctor: Мгновенная авто-починка окружения',
        subtitle: 'Очистить временные буферы .omni/tmp, инициализировать каталоги и синхронизировать lockfile',
        keywords: 'repair починка fix очистить tmp кэш восстановить',
        keepOpen: true,
        onExecute: async () => {
          setActionStatus('Выполнение авто-починки окружения…');
          try {
            const res = await apiPost<{ ok: boolean; repair: { resultingScore: number; actions: string[] } }>('/api/doctor/repair', {});
            setActionStatus(`Авто-починка OK · Индекс здоровья: ${res.repair.resultingScore}/100 (${res.repair.actions.length} действий)`);
            await onRefreshState?.();
          } catch (err) {
            setActionStatus(`Ошибка авто-починки: ${(err as Error).message}`);
          }
        },
      },
      {
        id: 'op-system-backup-export',
        group: 'Диагностика и Здоровье',
        title: 'Экспорт полного бэкапа системы (.omnipack)',
        subtitle: 'Скачать архив со снимками манифестов, доноров, эмуляторов и BLAKE3 подписью',
        keywords: 'backup бэкап экспорт архив omnipack zip скачать snapshot',
        keepOpen: true,
        onExecute: async () => {
          setActionStatus('Генерация резервной копии .omnipack…');
          try {
            const res = await fetch('/api/system/export-backup');
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const blob = await res.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `omniagents-backup-${new Date().toISOString().slice(0, 10)}.omnipack`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
            setActionStatus(`Бэкап успешно скачан (${(blob.size / 1024).toFixed(1)} КБ).`);
          } catch (err) {
            setActionStatus(`Ошибка бэкапа: ${(err as Error).message}`);
          }
        },
      },
      {
        id: 'op-emu-android',
        group: '5-OS Эмуляторы и Репозитории',
        title: 'Android: Запустить TinyDroid ART (:5555)',
        subtitle: 'ADB bridge, сенсорная поверхность, 420 МБ RAM, установка APK',
        keywords: 'android tinydroid adb apk эмулятор телефон мобайл 5os',
        onExecute: () => onNavigateTab('mobile'),
      },
      {
        id: 'op-emu-ios',
        group: '5-OS Эмуляторы и Репозитории',
        title: 'iOS: Переключить на iPhone WebKit Simulator',
        subtitle: '390×844 responsive surface, XCUITest bridge, Safari inspect',
        keywords: 'ios iphone webkit айфон эмулятор simulator 5os',
        onExecute: () => onNavigateTab('mobile'),
      },
      {
        id: 'op-github-analyzer',
        group: '5-OS Эмуляторы и Репозитории',
        title: 'GitHub: Анализ и Встраивание репозиториев',
        subtitle: 'Инспекция зависимостей, звезд, лицензии и встраивание в 5-OS профили',
        keywords: 'github analyzer git репозиторий embed встроить',
        onExecute: () => onNavigateTab('mobile'),
      },
      {
        id: 'op-edition-updater',
        group: 'Релизы и Обновления',
        title: 'Проверить OTA обновления (Windows Полная / Mobile Companion)',
        subtitle: 'Каналы stable, canary, mobile-ota и откат по BLAKE3',
        keywords: 'update ota обновление редакция windows mobile каналы stable canary',
        onExecute: () => onNavigateTab('releases'),
      },
    );

    // 0. Live 1-Click Operational Commands
    items.push(
      {
        id: 'op-sync-6-coders',
        group: 'Операции (1 клик)',
        title: 'Синхронизировать все 6 кодеров со встроенным роутером',
        subtitle: 'Обновить конфиги Claude Code, Codex, OpenCode, Cursor, Antigravity и OmniCoder',
        keywords: 'sync coders синхронизация кодеров router claude codex cursor opencode',
        keepOpen: true,
        onExecute: async () => {
          setActionStatus('Синхронизация 6 кодеров…');
          try {
            const res = await apiPost<{ syncedCount: number; totalCoders?: number; total?: number }>('/api/coders/sync-all', {
              useOmniRoute: true,
              omniRouteCombo: state?.omniRoute?.config.defaultCombo || 'omniroute/auto',
            });
            setActionStatus(`Синхронизировано кодеров: ${res.syncedCount}/${res.totalCoders ?? res.total ?? 6}.`);
          } catch (err) {
            setActionStatus(`Ошибка: ${(err as Error).message}`);
          }
        },
      },
      {
        id: 'op-run-gitleaks-watcher',
        group: 'Операции (1 клик)',
        title: 'Запустить фоновый наблюдатель GitLeaks Secret Guard',
        subtitle: 'Проверить src/ на утечки секретов и сохранить BLAKE3-квитанцию',
        keywords: 'watcher gitleaks секреты аудит наблюдатель проверка',
        keepOpen: true,
        onExecute: async () => {
          setActionStatus('Запуск GitLeaks Watcher…');
          try {
            const res = await apiPost<{ run: { status: string; summary: string; durationMs: number } }>(
              '/api/watchers/watch-gitleaks-src/run',
              {},
            );
            setActionStatus(`[${res.run.status.toUpperCase()}] ${res.run.summary} (${res.run.durationMs} мс)`);
          } catch (err) {
            setActionStatus(`Ошибка: ${(err as Error).message}`);
          }
        },
      },
      {
        id: 'op-harvest-distill',
        group: 'Операции (1 клик)',
        title: 'Импортировать трассы живых сессий в OmniDistill',
        subtitle: 'Извлечь проверенные пары запрос-ответ с санитизацией секретов',
        keywords: 'distill harvest trace трассы обучение лора lora',
        keepOpen: true,
        onExecute: async () => {
          setActionStatus('Сбор трасс из активных сессий…');
          try {
            const res = await apiPost<{ harvestedCount: number; redactedSecrets: number }>(
              '/api/distill/harvest-session',
              {},
            );
            await onRefreshState?.();
            setActionStatus(`Сохранено трасс: ${res.harvestedCount} (скрыто секретов: ${res.redactedSecrets}).`);
          } catch (err) {
            setActionStatus(`OmniDistill: ${(err as Error).message}`);
          }
        },
      },
      {
        id: 'op-win-top-processes',
        group: 'Операции (1 клик)',
        title: 'Windows-агент: Топ процессов по памяти (ALLOW)',
        subtitle: 'Отправить безопасную проверку процессов в консоль Win-ПК / хост-телеметрию',
        keywords: 'windows win процесс ram память локальная модель powershell',
        keepOpen: true,
        onExecute: async () => {
          setActionStatus('Запрос процессов через Windows-агент…');
          try {
            const res = await apiPost<{ task: { status: string; verdict: string; durationMs?: number } }>(
              '/api/windows-agent/dispatch',
              { prompt: 'Покажи топ процессов по памяти', backend: 'ollama' },
            );
            setActionStatus(`[${res.task.verdict.toUpperCase()}] ${res.task.status} (${res.task.durationMs ?? 0} мс).`);
          } catch (err) {
            setActionStatus(`Ошибка: ${(err as Error).message}`);
          }
        },
      },
      {
        id: 'op-win-open-cockpit',
        group: 'Операции (1 клик)',
        title: 'Открыть пульт управления Windows и локальной LLM',
        subtitle: 'Перейти в раздел «Удалённый Mobile» с консолью Win-ПК и скриптом .ps1',
        keywords: 'windows ps1 ollama lm studio пульт локальная модель',
        onExecute: () => {
          onNavigateTab('mobile');
        },
      },
      {
        id: 'op-omniroute-failover',
        group: 'Операции (1 клик)',
        title: 'Тест 429 Failover (встроенный роутер)',
        subtitle: 'Проверить автоматическое переключение провайдера и RTK-сжатие',
        keywords: 'failover 429 router шлюз тест баланс провайдер',
        keepOpen: true,
        onExecute: async () => {
          setActionStatus('Проверка 429 Failover…');
          try {
            const combo = state?.omniRoute?.config.defaultCombo || 'omniroute/auto';
            const res = await apiPost<{
              ok: boolean;
              completion?: {
                omniroute?: {
                  providerName?: string;
                  failoverTriggered?: boolean;
                  rtkSavedPct?: number;
                  attempts?: Array<{ ok: boolean; latencyMs: number }>;
                };
              };
            }>('/api/omniroute/chat-test', {
              model: combo,
              prompt: 'Тест автоматического 429 Failover и RTK-сжатия из Ctrl+K',
              dryRunOnly: true,
              simulateFirst429: true,
            });
            const meta = res.completion?.omniroute;
            await onRefreshState?.();
            setActionStatus(
              `Роутер OK · ${meta?.providerName || combo} · failover=${meta?.failoverTriggered ? 'да' : 'нет'} · попыток: ${meta?.attempts?.length ?? 1} · RTK -${meta?.rtkSavedPct ?? 0}%`,
            );
          } catch (err) {
            setActionStatus(`Ошибка роутера: ${(err as Error).message}`);
          }
        },
      },
      {
        id: 'op-spawn-explore-subagent',
        group: 'Операции (1 клик)',
        title: 'Запустить субагента-разведчика (Explore) в активной сессии',
        subtitle: 'Асинхронный поиск /rg blake3 с возможностью слияния результата в родителя',
        keywords: 'subagent субагент explore разведчик rg поиск opencode',
        keepOpen: true,
        onExecute: async () => {
          const target = liveSessions.find((s) => !s.archived && !s.parentSessionId) ?? liveSessions[0];
          if (!target) {
            setActionStatus('Нет активной сессии для запуска субагента.');
            return;
          }
          setActionStatus(`Запуск субагента Explore для «${target.title}»…`);
          try {
            const res = await apiPost<{ subagent: { id: string; title: string } }>(
              `/api/remote/sessions/${encodeURIComponent(target.id)}/subagent`,
              { role: 'explore', task: '/rg blake3', autoRun: true },
            );
            setActionStatus(`Субагент запущен: ${res.subagent.title}`);
          } catch (err) {
            setActionStatus(`Ошибка субагента: ${(err as Error).message}`);
          }
        },
      },
      {
        id: 'op-new-session-claude',
        group: 'Операции (1 клик)',
        title: 'Создать новую сессию агента (Claude Code)',
        subtitle: 'Открыть свежий тред с матрицей разрешений и чекпоинтами',
        keywords: 'new session новая сессия claude code агент создать',
        onExecute: async () => {
          try {
            const res = await apiPost<{ session: { id: string } }>('/api/remote/sessions', {
              coder: 'claude_code',
              persona: 'antigravity_mobile',
            });
            if (onOpenAgentsTab) onOpenAgentsTab(res.session.id);
            else onNavigateTab('agents');
          } catch {
            onNavigateTab('agents');
          }
        },
      },
      ...(onOpenMobileClient
        ? [
            {
              id: 'op-mobile-antigravity',
              group: 'Мобильный клиент',
              title: 'Открыть Omni Antigravity Mobile (полноэкранный режим)',
              subtitle: 'Смартфон-клиент: голос, Auto-Accept, !shell, субагенты и HITL',
              keywords: 'mobile antigravity телефон мобильный клиент pwa',
              onExecute: () => onOpenMobileClient('antigravity_mobile'),
            },
            {
              id: 'op-mobile-opencode',
              group: 'Мобильный клиент',
              title: 'Открыть Omni OpenCode Mobile (полноэкранный режим)',
              subtitle: 'Терминальный мобильный режим с PTY, Diff и матрицей разрешений',
              keywords: 'mobile opencode терминал мобильный клиент pwa',
              onExecute: () => onOpenMobileClient('opencode_mobile'),
            },
          ]
        : []),
    );

    // 0.5 Live Agent Sessions (pinned first, non-archived prioritized)
    const sortedSessions = [...liveSessions]
      .filter((s) => !s.archived)
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
    for (const sess of sortedSessions) {
      items.push({
        id: `session-${sess.id}`,
        group: 'Сессии агентов',
        title: `${sess.pinned ? '★ ' : ''}${sess.parentSessionId ? `[sub:${sess.subagentRole || 'task'}] ` : ''}${sess.title}`,
        subtitle: `${sess.coder} · ${sess.executionMode.toUpperCase()} · ${sess.status}${sess.autoAccept ? ' · Auto-Accept' : ''}`,
        keywords: `session сессия агент ${sess.title} ${sess.coder} ${sess.executionMode} ${sess.subagentRole || ''}`,
        onExecute: () => {
          if (onOpenAgentsTab) onOpenAgentsTab(sess.id);
          else onNavigateTab('agents');
        },
      });
    }

    // 1. Navigation tabs
    for (const nav of navItems) {
      items.push({
        id: `nav-${nav.id}`,
        group: 'Разделы OmniAgents OS',
        title: nav.label,
        subtitle: nav.breadcrumb,
        keywords: `${nav.id} ${nav.label} ${nav.breadcrumb}`,
        onExecute: () => onNavigateTab(nav.id),
      });
    }

    // 2. Quick autonomous DAG recipes
    items.push(
      {
        id: 'quick-dag-allsports',
        group: 'Авто-Оркестратор (DAG)',
        title: 'Синтез DAG: AllSports 3D Биомеханика и исправление вальгуса',
        subtitle: 'Запустить 5-фазный кинематический аудит и генерацию edits.json',
        keywords: 'allsports 3d биомеханика вальгус мышцы edits dag',
        onExecute: () =>
          onOpenOrchestratorWithPrompt(
            'Провести кинематический аудит приседания со штангой powerlifting_back_squat, обнаружить вальгусный коллапс коленей и сгенерировать edits.json',
          ),
      },
      {
        id: 'quick-dag-security',
        group: 'Авто-Оркестратор (DAG)',
        title: 'Синтез DAG: GitLeaks + VaultCore E2EE аудит безопасности',
        subtitle: 'Проверить репозиторий на утечки секретов в режиме AIRGAPPED',
        keywords: 'gitleaks vaultcore security безопасность утечки секреты',
        onExecute: () =>
          onOpenOrchestratorWithPrompt(
            'Проверить репозиторий на утечки токенов и API ключей через gitleaks и запечатать секреты в VaultCore E2EE',
          ),
      },
      {
        id: 'quick-dag-ast',
        group: 'Авто-Оркестратор (DAG)',
        title: 'Синтез DAG: AST-Grep структурный поиск и Test-Impact',
        subtitle: 'Найти unwrap() и вычислить граф затронутых тестов',
        keywords: 'ast-grep refactor рефакторинг test-impact unwrap',
        onExecute: () =>
          onOpenOrchestratorWithPrompt(
            'Найти все вызовы unwrap() через ast-grep, рассчитать test-impact граф и сделать CAS snapshot',
          ),
      },
      {
        id: 'quick-disk-inspector',
        group: 'Рабочее пространство и диск',
        title: 'Инспектор диска и артефактов (.omni, skills/, patches/, src/)',
        subtitle: 'Просмотреть реальные файлы на диске с проверкой BLAKE3 и скачиванием',
        keywords: 'disk files omni explorer инспектор диск файлы артефакты blake3',
        onExecute: () => onOpenDiskInspector?.('.omni'),
      },
      {
        id: 'quick-toggle-theme',
        group: 'Интерфейс',
        title: 'Переключить тему оформления (Dark Obsidian / Daylight Paper)',
        subtitle: 'Сменить цветовую схему рабочего пространства',
        keywords: 'theme тема светлая темная dark light',
        onExecute: onToggleTheme,
      },
    );

    // 3. Skills (top searchable from state)
    if (state?.skills) {
      for (const sk of state.skills) {
        items.push({
          id: `skill-${sk.id}`,
          group: 'Навыки SKILL.md (52)',
          title: `${sk.id} — ${sk.title}`,
          subtitle: sk.summary,
          keywords: `${sk.id} ${sk.title} ${sk.category} ${sk.keywords.join(' ')}`,
          onExecute: () => onOpenOrchestratorWithPrompt(`Активировать навык ${sk.id} (${sk.title}): ${sk.summary}`),
        });
      }
    }

    // 4. MCP Servers (72)
    if (state?.mcpServers) {
      for (const m of state.mcpServers) {
        items.push({
          id: `mcp-${m.id}`,
          group: 'MCP Серверы (72)',
          title: m.id,
          subtitle: `${m.domainName} · ${m.capabilities}`,
          keywords: `${m.id} ${m.domainName} ${m.capabilities} ${m.tools.join(' ')}`,
          onExecute: () => onNavigateTab('mcp'),
        });
      }
    }

    return items;
  }, [navItems, state, liveSessions, onNavigateTab, onOpenAgentsTab, onOpenMobileClient, onOpenOrchestratorWithPrompt, onOpenDiskInspector, onRefreshState, onToggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions.slice(0, 14);
    const tokens = q.split(/\s+/).filter(Boolean);
    return actions
      .filter((a) => {
        const hay = `${a.title} ${a.subtitle} ${a.keywords} ${a.group}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 16);
  }, [actions, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  const executeItem = (target: CommandPaletteAction) => {
    void target.onExecute();
    if (!target.keepOpen) onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => (filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filtered[activeIdx];
      if (target) {
        executeItem(target);
      } else if (query.trim().length > 0) {
        onOpenOrchestratorWithPrompt(query.trim());
        onClose();
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Глобальная командная палитра OmniAgents"
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 px-4 bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0E131F] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Поиск по разделам, ${state?.skills.length ?? 51} навыкам, ${state?.mcpServers.length ?? 76} MCP-серверам и DAG-рецептам...`}
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            aria-label="Закрыть палитру"
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {actionStatus && (
          <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs font-mono text-emerald-800 dark:text-emerald-300">
            {actionStatus}
          </div>
        )}

        <div className="max-h-96 overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Ничего не найдено по запросу «{query}». Нажмите Enter, чтобы синтезировать DAG в Авто-Оркестраторе.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const active = idx === activeIdx;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => executeItem(item)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg flex items-center justify-between gap-3 transition-colors ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {item.group.includes('Операции') ? (
                        <Zap className="w-3.5 h-3.5 shrink-0 opacity-80" />
                      ) : item.group.includes('Сессии') ? (
                        <Bot className="w-3.5 h-3.5 shrink-0 opacity-80" />
                      ) : item.group.includes('DAG') ? (
                        <Sparkles className="w-3.5 h-3.5 shrink-0 opacity-80" />
                      ) : item.group.includes('MCP') ? (
                        <Blocks className="w-3.5 h-3.5 shrink-0 opacity-80" />
                      ) : (
                        <Terminal className="w-3.5 h-3.5 shrink-0 opacity-80" />
                      )}
                      <span className="text-xs font-semibold truncate">{item.title}</span>
                    </div>
                    <div className={`text-[11px] truncate pl-5 ${active ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'}`}>
                      {item.subtitle}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-[10px] font-mono ${active ? 'text-blue-100' : 'text-slate-400'}`}>
                      {item.group.split(' ')[0]}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 opacity-70" />
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex items-center justify-between text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Command className="w-3 h-3" /> ↑↓ навигация · Enter выполнить · Esc закрыть
          </span>
          <span className="font-mono">Ctrl+K / ⌘K</span>
        </div>
      </div>
    </div>
  );
};
