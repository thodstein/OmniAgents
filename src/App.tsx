import React, { useCallback, useEffect, useState } from 'react';
import {
  Blocks,
  Cpu,
  FlaskConical,
  HardDriveDownload,
  Layers,
  Menu,
  Moon,
  Presentation,
  Search,
  Smartphone,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { apiGet, type OmniAppState } from './api/client';
import { FleetView } from './components/FleetView';
import { CoderEconomyView } from './components/CoderEconomyView';
import { ResearchQaLabView } from './components/ResearchQaLabView';
import { McpSkillsView } from './components/McpSkillsView';
import { SyncSwitchView } from './components/SyncSwitchView';
import { DistillView } from './components/DistillView';
import { ReleasesRegistryView } from './components/ReleasesRegistryView';
import { StudioScienceView } from './components/StudioScienceView';
import { MobileApkView } from './components/MobileApkView';

type TabId = 'fleet' | 'coder' | 'research_qa' | 'mcp' | 'sync' | 'distill' | 'releases' | 'studio' | 'mobile';

const NAV_ITEMS: Array<{ id: TabId; label: string; breadcrumb: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'fleet', label: 'Флот и Рой', breadcrumb: 'Оркестратор / Флот и 48 фич', icon: Layers },
  { id: 'coder', label: 'OmniCoder и Контекст', breadcrumb: 'Ядро / SkillRouter v2 и Экономия', icon: Terminal },
  { id: 'research_qa', label: 'Поиск, CDP и OmniQA', breadcrumb: 'Этапы A2 & A6 / Поиск, Context7, QA Lab', icon: Search },
  { id: 'mcp', label: 'MCP и 50 Навыков', breadcrumb: 'Инструменты / 72 MCP и SKILL.md', icon: Blocks },
  { id: 'sync', label: 'OmniSync и Сеть', breadcrumb: 'Кодеры / OmniSync, Switch, RoadShield', icon: Cpu },
  { id: 'distill', label: 'OmniDistill Trainer', breadcrumb: 'Модели / Дистилляция и LoRA', icon: FlaskConical },
  { id: 'releases', label: 'Релизы, Доноры и GC', breadcrumb: 'Реестр / Release Factory и 74 донора', icon: HardDriveDownload },
  { id: 'studio', label: 'Студия, 3D и Наука', breadcrumb: 'Студия / OmniSlides, 3D/Видео и MedVerify', icon: Presentation },
  { id: 'mobile', label: 'Android APK Пульт', breadcrumb: 'Мобильный клиент / OmniAgents APK', icon: Smartphone },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('fleet');
  const [state, setState] = useState<OmniAppState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const fetchState = useCallback(async () => {
    try {
      const data = await apiGet<OmniAppState>('/api/state');
      setState(data);
      setLoadError(null);
    } catch (err) {
      setLoadError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  const handleNavigate = (tab: string) => {
    if (NAV_ITEMS.some((n) => n.id === tab)) {
      setActiveTab(tab as TabId);
      setMobileMenuOpen(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      {/* Desktop Left Sidebar (260px) */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131F]">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
            OmniAgents OS
          </span>
          <span className="text-xs font-mono text-slate-500">{state?.appVersion ?? 'v8.1.0'}</span>
        </div>

        <nav aria-label="Основная навигация" className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors text-left ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center justify-between">
            <span>Контур 1</span>
            <span className="font-mono">Pure Rust · FRB v2</span>
          </div>
          <div className="flex items-center justify-between">
            <span>PrivacyGate</span>
            <span className="font-mono truncate max-w-[130px]">{state?.privacyScope ?? 'STANDARD'}</span>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white dark:bg-[#0E131F] border-r border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
              <span className="font-bold text-slate-900 dark:text-slate-100">OmniAgents OS</span>
              <button
                type="button"
                aria-label="Закрыть меню"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded text-slate-600 dark:text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav aria-label="Мобильное меню" className="p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md text-left ${
                      activeTab === item.id
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
          <button
            type="button"
            aria-label="Закрыть подложку меню"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-black/50"
          />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on Left, Theme + 1 Primary Action on Right */}
        <header className="h-16 px-4 lg:px-8 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131F] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Открыть навигацию"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-md border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm font-medium text-slate-600 dark:text-slate-400 truncate">
              {activeNav.breadcrumb}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              aria-label={darkMode ? 'Переключить на светлую тему Daylight Paper' : 'Переключить на тёмную тему Dark Obsidian'}
              onClick={() => setDarkMode((d) => !d)}
              className="p-2 rounded-md border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('releases')}
              className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              Релизы и Доноры
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loadError ? (
            <div role="alert" className="p-5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200">
              Не удалось загрузить состояние OmniAgents OS: {loadError}
            </div>
          ) : !state ? (
            <div className="space-y-4">
              <div className="h-24 rounded-lg bg-slate-200/70 dark:bg-slate-800/50" />
              <div className="h-64 rounded-lg bg-slate-200/70 dark:bg-slate-800/50" />
            </div>
          ) : (
            <>
              {activeTab === 'fleet' && <FleetView state={state} onRefresh={fetchState} onNavigateTab={handleNavigate} />}
              {activeTab === 'coder' && <CoderEconomyView state={state} onRefresh={fetchState} />}
              {activeTab === 'research_qa' && <ResearchQaLabView state={state} onRefresh={fetchState} />}
              {activeTab === 'mcp' && <McpSkillsView state={state} onRefresh={fetchState} />}
              {activeTab === 'sync' && <SyncSwitchView state={state} onRefresh={fetchState} />}
              {activeTab === 'distill' && <DistillView state={state} onRefresh={fetchState} />}
              {activeTab === 'releases' && <ReleasesRegistryView state={state} onRefresh={fetchState} />}
              {activeTab === 'studio' && (
                <StudioScienceView
                  onLinkToResearch={() => handleNavigate('research_qa')}
                  onDispatchWorkerTask={() => handleNavigate('fleet')}
                />
              )}
              {activeTab === 'mobile' && <MobileApkView state={state} onRefresh={fetchState} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
