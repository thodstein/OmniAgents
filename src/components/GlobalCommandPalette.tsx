import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Blocks, Command, Search, Sparkles, Terminal, X } from 'lucide-react';
import type { OmniAppState } from '../api/client';

export interface CommandPaletteAction {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  keywords: string;
  onExecute: () => void;
}

interface Props {
  open: boolean;
  onClose: () => void;
  state: OmniAppState | null;
  navItems: Array<{ id: string; label: string; breadcrumb: string }>;
  onNavigateTab: (tab: string) => void;
  onOpenOrchestratorWithPrompt: (prompt: string) => void;
  onOpenDiskInspector?: (dir?: string) => void;
  onToggleTheme: () => void;
}

export const GlobalCommandPalette: React.FC<Props> = ({
  open,
  onClose,
  state,
  navItems,
  onNavigateTab,
  onOpenOrchestratorWithPrompt,
  onOpenDiskInspector,
  onToggleTheme,
}) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo<CommandPaletteAction[]>(() => {
    const items: CommandPaletteAction[] = [];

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
  }, [navItems, state, onNavigateTab, onOpenOrchestratorWithPrompt, onToggleTheme]);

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
        target.onExecute();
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
            placeholder="Поиск по разделам, 52 навыкам, 72 MCP-серверам и DAG-рецептам..."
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
                  onClick={() => {
                    item.onExecute();
                    onClose();
                  }}
                  className={`w-full text-left px-3 py-2.5 rounded-lg flex items-center justify-between gap-3 transition-colors ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {item.group.includes('DAG') ? (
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
