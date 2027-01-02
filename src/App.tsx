import React, { Suspense, useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Blocks,
  Code2,
  Command,
  Cpu,
  FlaskConical,
  HardDrive,
  HardDriveDownload,
  Layers,
  Menu,
  Moon,
  Presentation,
  RefreshCw,
  Search,
  Smartphone,
  Sun,
  Terminal,
  Workflow,
  X,
} from 'lucide-react';
import { apiGet, type OmniAppState } from './api/client';
import { GlobalCommandPalette } from './components/GlobalCommandPalette';
import { WorkspaceInspectorModal } from './components/WorkspaceInspectorModal';
import { OmniDoctorModal } from './components/OmniDoctorModal';
import type { MobilePersona } from './hooks/useRemoteBridge';

const FleetView = React.lazy(() => import('./components/FleetView').then((m) => ({ default: m.FleetView })));
const AgentsControlView = React.lazy(() => import('./components/AgentsControlView').then((m) => ({ default: m.AgentsControlView })));
const WorkspaceIdeView = React.lazy(() => import('./components/WorkspaceIdeView').then((m) => ({ default: m.WorkspaceIdeView })));
const AgentOrchestratorView = React.lazy(() => import('./components/AgentOrchestratorView').then((m) => ({ default: m.AgentOrchestratorView })));
const CoderEconomyView = React.lazy(() => import('./components/CoderEconomyView').then((m) => ({ default: m.CoderEconomyView })));
const ResearchQaLabView = React.lazy(() => import('./components/ResearchQaLabView').then((m) => ({ default: m.ResearchQaLabView })));
const McpSkillsView = React.lazy(() => import('./components/McpSkillsView').then((m) => ({ default: m.McpSkillsView })));
const SyncSwitchView = React.lazy(() => import('./components/SyncSwitchView').then((m) => ({ default: m.SyncSwitchView })));
const DistillView = React.lazy(() => import('./components/DistillView').then((m) => ({ default: m.DistillView })));
const ReleasesRegistryView = React.lazy(() => import('./components/ReleasesRegistryView').then((m) => ({ default: m.ReleasesRegistryView })));
const StudioScienceView = React.lazy(() => import('./components/StudioScienceView').then((m) => ({ default: m.StudioScienceView })));
const MobileApkView = React.lazy(() => import('./components/MobileApkView').then((m) => ({ default: m.MobileApkView })));
const MobileFrankensteinApp = React.lazy(() => import('./components/MobileFrankensteinApp').then((m) => ({ default: m.MobileFrankensteinApp })));

function ViewLoadingSkeleton() {
  return (
    <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Загрузка раздела">
      <div className="h-12 rounded-lg bg-slate-200/70 dark:bg-slate-800/60" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="h-32 rounded-lg bg-slate-200/60 dark:bg-slate-800/50" />
        <div className="h-32 rounded-lg bg-slate-200/60 dark:bg-slate-800/50" />
        <div className="h-32 rounded-lg bg-slate-200/60 dark:bg-slate-800/50" />
      </div>
      <div className="h-64 rounded-lg bg-slate-200/50 dark:bg-slate-800/40" />
    </div>
  );
}

type TabId =
  | 'fleet'
  | 'agents'
  | 'ide'
  | 'orchestrator'
  | 'coder'
  | 'research_qa'
  | 'mcp'
  | 'sync'
  | 'distill'
  | 'releases'
  | 'studio'
  | 'mobile';

const NAV_ITEMS: Array<{ id: TabId; label: string; breadcrumb: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'fleet', label: 'Дашборд и Флот', breadcrumb: 'Дашборд / Сводка, быстрое управление и рой', icon: Layers },
  { id: 'agents', label: 'Управление агентами', breadcrumb: 'Агенты / Antigravity, OpenCode, Claude Code и OmniCoder', icon: Terminal },
  { id: 'ide', label: 'Код и IDE', breadcrumb: 'IDE Workbench / Редактор файлов, CAS-бэкапы и Live Runner', icon: Code2 },
  { id: 'orchestrator', label: 'Авто-Оркестратор', breadcrumb: 'Автономный агент / Порядок навыков, плагинов и MCP (DAG)', icon: Workflow },
  { id: 'coder', label: 'OmniCoder и Контекст', breadcrumb: 'Ядро / SkillRouter v2 и Экономия', icon: Cpu },
  { id: 'research_qa', label: 'Поиск, CDP и OmniQA', breadcrumb: 'Этапы A2 & A6 / Поиск, Context7, QA Lab', icon: Search },
  { id: 'mcp', label: 'MCP и Навыки', breadcrumb: 'Инструменты / MCP-серверы и SKILL.md', icon: Blocks },
  { id: 'sync', label: 'OmniSync и Сеть', breadcrumb: 'Кодеры / OmniSync, Switch, RoadShield', icon: Cpu },
  { id: 'distill', label: 'OmniDistill Trainer', breadcrumb: 'Модели / Дистилляция и LoRA', icon: FlaskConical },
  { id: 'releases', label: 'Релизы и Обновления', breadcrumb: 'Реестр / Версии Windows Full & Mobile, доноры и Release Factory', icon: HardDriveDownload },
  { id: 'studio', label: 'Студия, 3D и Наука', breadcrumb: 'Студия / AllSports 3D, OmniSlides и MedVerify', icon: Presentation },
  { id: 'mobile', label: 'Mobile и Эмуляторы', breadcrumb: 'Кросс-платформа / 5 OS Эмуляторов (TinyDroid), QR-мост и Mobile', icon: Smartphone },
];

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Непредвиденная ошибка интерфейса' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full p-5 rounded-lg bg-[#111827] border border-red-800/70 space-y-3">
            <h2 className="text-base font-bold text-white">Восстановление интерфейса OmniAgents OS</h2>
            <p className="text-xs text-slate-300 font-mono break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
            >
              Перезагрузить приложение
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function detectMobileUrlMode(): { isMobile: boolean; persona: MobilePersona } {
  const params = new URLSearchParams(window.location.search);
  const isMobile =
    params.get('mode') === 'mobile' ||
    window.location.pathname === '/mobile' ||
    window.location.pathname === '/mobile/';
  const persona: MobilePersona =
    params.get('persona') === 'opencode_mobile' ? 'opencode_mobile' : 'antigravity_mobile';
  return { isMobile, persona };
}

export default function App() {
  const initialMobile = detectMobileUrlMode();
  const [mobileClientMode, setMobileClientMode] = useState(initialMobile.isMobile);
  const [mobilePersona, setMobilePersona] = useState<MobilePersona>(initialMobile.persona);
  const [activeTab, setActiveTab] = useState<TabId>('fleet');
  const [state, setState] = useState<OmniAppState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [doctorOpen, setDoctorOpen] = useState(false);
  const [diskInspectorOpen, setDiskInspectorOpen] = useState(false);
  const [diskInspectorDir, setDiskInspectorDir] = useState('.omni');
  const [orchestratorPrompt, setOrchestratorPrompt] = useState<string | undefined>(undefined);
  const [fleetTaskPrompt, setFleetTaskPrompt] = useState<string | undefined>(undefined);
  const [researchTopic, setResearchTopic] = useState<string | undefined>(undefined);
  const [selectedAgentSessionId, setSelectedAgentSessionId] = useState<string | undefined>(undefined);
  const [ideInitialFile, setIdeInitialFile] = useState<string | undefined>(undefined);
  const [pendingAttachFile, setPendingAttachFile] = useState<string | undefined>(undefined);
  const [coderInitialSnippet, setCoderInitialSnippet] = useState<string | undefined>(undefined);
  const [coderInitialPath, setCoderInitialPath] = useState<string | undefined>(undefined);
  const [qaInitialFile, setQaInitialFile] = useState<string | undefined>(undefined);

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
    void fetchState();
  }, [fetchState]);

  // Auto-retry if initial load hit a transient restart error
  useEffect(() => {
    if (!loadError || state) return;
    const timer = window.setTimeout(() => {
      void fetchState();
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [loadError, state, fetchState]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  const handleNavigate = (tab: string) => {
    if (NAV_ITEMS.some((n) => n.id === tab)) {
      setActiveTab(tab as TabId);
      setMobileMenuOpen(false);
    }
  };

  const handleOpenOrchestratorWithPrompt = (promptText: string) => {
    setOrchestratorPrompt(promptText);
    setActiveTab('orchestrator');
    setMobileMenuOpen(false);
  };

  const handleDispatchToFleet = (promptText: string) => {
    setFleetTaskPrompt(promptText);
    setActiveTab('fleet');
    setMobileMenuOpen(false);
  };

  const handleOpenResearchTopic = (topicText: string) => {
    setResearchTopic(topicText);
    setActiveTab('research_qa');
    setMobileMenuOpen(false);
  };

  const handleOpenAgentsTab = (sessionId?: string) => {
    setSelectedAgentSessionId(sessionId);
    setActiveTab('agents');
    setMobileMenuOpen(false);
  };

  const handleOpenFileInIde = (filePath: string) => {
    setIdeInitialFile(filePath);
    setActiveTab('ide');
    setMobileMenuOpen(false);
  };

  const handleSendFileToAgent = (filePath: string) => {
    setPendingAttachFile(filePath);
    setActiveTab('agents');
    setMobileMenuOpen(false);
  };

  const handleOpenCoderWithSnippet = (snippet: string, filePath?: string) => {
    setCoderInitialSnippet(snippet);
    setCoderInitialPath(filePath);
    setActiveTab('coder');
    setMobileMenuOpen(false);
  };

  const handleOpenImpactLab = (filePath: string) => {
    setQaInitialFile(filePath);
    setActiveTab('research_qa');
    setMobileMenuOpen(false);
  };

  const handleOpenDiskInspector = (dir = '.omni') => {
    setDiskInspectorDir(dir);
    setDiskInspectorOpen(true);
  };

  useEffect(() => {
    const onPopState = () => {
      const next = detectMobileUrlMode();
      setMobileClientMode(next.isMobile);
      setMobilePersona(next.persona);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleOpenMobileClient = (persona: MobilePersona = 'antigravity_mobile') => {
    setMobilePersona(persona);
    setMobileClientMode(true);
    const nextUrl = `/?mode=mobile&persona=${persona}`;
    window.history.pushState({}, '', nextUrl);
  };

  const handleExitMobileClient = () => {
    setMobileClientMode(false);
    window.history.pushState({}, '', '/');
  };

  if (mobileClientMode) {
    return (
      <AppErrorBoundary>
        <Suspense
          fallback={
            <div className="dark min-h-screen bg-[#0B0F17] p-6">
              <ViewLoadingSkeleton />
            </div>
          }
        >
          <MobileFrankensteinApp
            appState={state}
            initialPersona={mobilePersona}
            onRefreshAppState={fetchState}
            onExitToDesktop={handleExitMobileClient}
          />
        </Suspense>
      </AppErrorBoundary>
    );
  }

  return (
    <AppErrorBoundary>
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

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center justify-between gap-2">
            <span>Редакция</span>
            <span className="font-mono text-blue-600 dark:text-blue-400 font-semibold">Windows Полная</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>Ядро</span>
            <span className="font-mono text-slate-700 dark:text-slate-300">Rust · FRB v2</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span>PrivacyGate</span>
            <span className="font-mono text-slate-700 dark:text-slate-300">
              {state?.privacyScope === 'AIRGAPPED_LOCAL_ONLY' ? 'Air-Gapped' : 'Cloud + Local'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => handleOpenDiskInspector('.omni')}
            aria-label="Открыть инспектор диска и артефактов .omni"
            className="w-full inline-flex items-center justify-between px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300 hover:border-blue-500 transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5 text-slate-400" />
              <span>Файлы .omni</span>
            </span>
            <span className="font-mono text-[10px] text-slate-400">Диск</span>
          </button>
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
        {/* Top Bar Contract: Breadcrumb on Left, Command Search + Theme + 1 Primary Action on Right */}
        <header className="h-14 px-4 lg:px-8 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131F] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Открыть навигацию"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-md border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm font-medium text-slate-700 dark:text-slate-300 truncate">
              {activeNav.breadcrumb}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDoctorOpen(true)}
              aria-label="Открыть предрейсовую диагностику OmniDoctor"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-emerald-500 hover:text-emerald-500 dark:hover:text-emerald-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Activity className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
              <span className="hidden sm:inline">OmniDoctor</span>
            </button>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Открыть быстрый поиск и команды (Ctrl+K)"
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-blue-500 transition-colors whitespace-nowrap shrink-0"
            >
              <Command className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Команды</span>
              <span className="font-mono text-[10px] text-slate-400 hidden md:inline">Ctrl+K</span>
            </button>
            <button
              type="button"
              aria-label={darkMode ? 'Переключить на светлую тему Daylight Paper' : 'Переключить на тёмную тему Dark Obsidian'}
              onClick={() => setDarkMode((d) => !d)}
              className="p-2 rounded-md border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => handleOpenMobileClient('antigravity_mobile')}
              aria-label="Открыть полноэкранный мобильный клиент"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Мобильный пульт</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loadError ? (
            <div role="alert" className="p-5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>Не удалось загрузить состояние OmniAgents OS: {loadError}</div>
              <button
                type="button"
                onClick={() => void fetchState()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-medium shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Повторить подключение
              </button>
            </div>
          ) : !state ? (
            <div className="space-y-4">
              <div className="h-24 rounded-lg bg-slate-200/70 dark:bg-slate-800/50" />
              <div className="h-64 rounded-lg bg-slate-200/70 dark:bg-slate-800/50" />
            </div>
          ) : (
            <>
              {/* Global Workbench Status Strip (HUD) */}
              <div className="mb-3 px-3.5 py-1.5 rounded-lg bg-white/70 dark:bg-[#0E131F]/80 backdrop-blur border border-slate-200/80 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300">
                  <div className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="font-semibold text-slate-800 dark:text-slate-100">OmniDoctor: 98/100</span>
                    <span className="text-slate-400 hidden sm:inline">Здоров</span>
                  </div>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <div className="inline-flex items-center gap-1.5 font-mono text-[11px]">
                    <span className="text-slate-400">Кодер:</span>
                    <span className="text-blue-600 dark:text-blue-400 font-medium">Claude Code · Sonnet 4.6</span>
                  </div>
                  <span className="text-slate-300 dark:text-slate-700 hidden md:inline">|</span>
                  <div className="hidden md:inline-flex items-center gap-1.5 font-mono text-[11px]">
                    <span className="text-slate-400">RoadShield:</span>
                    <span className="text-emerald-600 dark:text-emerald-400">Sing-Box · VLESS</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleNavigate('ide')}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                      activeTab === 'ide'
                        ? 'bg-blue-600 text-white font-medium'
                        : 'border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-400'
                    }`}
                  >
                    IDE
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavigate('orchestrator')}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                      activeTab === 'orchestrator'
                        ? 'bg-blue-600 text-white font-medium'
                        : 'border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-400'
                    }`}
                  >
                    DAG
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavigate('mobile')}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                      activeTab === 'mobile'
                        ? 'bg-blue-600 text-white font-medium'
                        : 'border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-blue-400'
                    }`}
                  >
                    5-OS Эмуляторы
                  </button>
                  <button
                    type="button"
                    onClick={() => setDoctorOpen(true)}
                    className="px-2 py-0.5 rounded text-[11px] font-mono border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20"
                  >
                    Диагностика
                  </button>
                </div>
              </div>

              <AppErrorBoundary key={activeTab}>
                <Suspense fallback={<ViewLoadingSkeleton />}>
                  {activeTab === 'fleet' && (
                    <FleetView
                      state={state}
                      onRefresh={fetchState}
                      onNavigateTab={handleNavigate}
                      onPlanInOrchestrator={handleOpenOrchestratorWithPrompt}
                      onOpenAgentsTab={handleOpenAgentsTab}
                      onOpenMobileClient={handleOpenMobileClient}
                      initialTaskPrompt={fleetTaskPrompt}
                      onOpenFileInIde={handleOpenFileInIde}
                    />
                  )}
                  {activeTab === 'agents' && (
                    <AgentsControlView
                      state={state}
                      onRefresh={fetchState}
                      onOpenMobileClient={handleOpenMobileClient}
                      onNavigateTab={handleNavigate}
                      onPlanInOrchestrator={handleOpenOrchestratorWithPrompt}
                      onOpenFileInIde={handleOpenFileInIde}
                      initialSessionId={selectedAgentSessionId}
                      initialAttachFile={pendingAttachFile}
                      onConsumeAttachFile={() => setPendingAttachFile(undefined)}
                    />
                  )}
                  {activeTab === 'ide' && (
                    <WorkspaceIdeView
                      initialFilePath={ideInitialFile}
                      onSendFileToAgent={handleSendFileToAgent}
                      onRefreshState={fetchState}
                      onNavigateTab={handleNavigate}
                      onPlanInOrchestrator={handleOpenOrchestratorWithPrompt}
                      onOpenCoderWithSnippet={handleOpenCoderWithSnippet}
                      onOpenImpactLab={handleOpenImpactLab}
                    />
                  )}
                  {activeTab === 'orchestrator' && (
                    <AgentOrchestratorView
                      state={state}
                      onRefresh={fetchState}
                      onNavigateTab={handleNavigate}
                      onDispatchToFleet={handleDispatchToFleet}
                      onOpenAgentsTab={handleOpenAgentsTab}
                      onOpenDiskInspector={handleOpenDiskInspector}
                      initialPrompt={orchestratorPrompt}
                      onOpenFileInIde={handleOpenFileInIde}
                      onOpenCoderWithSnippet={handleOpenCoderWithSnippet}
                      onOpenImpactLab={handleOpenImpactLab}
                    />
                  )}
                  {activeTab === 'coder' && (
                    <CoderEconomyView
                      state={state}
                      onRefresh={fetchState}
                      onOpenFileInIde={handleOpenFileInIde}
                      initialCodeSnippet={coderInitialSnippet}
                      initialSourcePath={coderInitialPath}
                    />
                  )}
                  {activeTab === 'research_qa' && (
                    <ResearchQaLabView
                      state={state}
                      onRefresh={fetchState}
                      initialResearchTopic={researchTopic}
                      onOpenFileInIde={handleOpenFileInIde}
                      onPlanInOrchestrator={handleOpenOrchestratorWithPrompt}
                      initialChangedFile={qaInitialFile}
                    />
                  )}
                  {activeTab === 'mcp' && (
                    <McpSkillsView
                      state={state}
                      onRefresh={fetchState}
                      onPlanInOrchestrator={handleOpenOrchestratorWithPrompt}
                      onOpenAgentsTab={handleOpenAgentsTab}
                    />
                  )}
                  {activeTab === 'sync' && <SyncSwitchView state={state} onRefresh={fetchState} />}
                  {activeTab === 'distill' && <DistillView state={state} onRefresh={fetchState} />}
                  {activeTab === 'releases' && (
                    <ReleasesRegistryView
                      state={state}
                      onRefresh={fetchState}
                      onOpenFileInIde={handleOpenFileInIde}
                    />
                  )}
                  {activeTab === 'studio' && (
                    <StudioScienceView
                      onLinkToResearch={(topic) => handleOpenResearchTopic(topic)}
                      onDispatchWorkerTask={(title, prompt) => handleDispatchToFleet(`${title}: ${prompt}`)}
                      onPlanInOrchestrator={handleOpenOrchestratorWithPrompt}
                    />
                  )}
                  {activeTab === 'mobile' && (
                    <MobileApkView
                      state={state}
                      onRefresh={fetchState}
                      onOpenMobileClient={handleOpenMobileClient}
                    />
                  )}
                </Suspense>
              </AppErrorBoundary>
            </>
          )}
        </main>
      </div>

      <GlobalCommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        state={state}
        navItems={NAV_ITEMS.map(({ id, label, breadcrumb }) => ({ id, label, breadcrumb }))}
        onNavigateTab={handleNavigate}
        onOpenAgentsTab={handleOpenAgentsTab}
        onOpenMobileClient={handleOpenMobileClient}
        onOpenOrchestratorWithPrompt={handleOpenOrchestratorWithPrompt}
        onOpenDiskInspector={handleOpenDiskInspector}
        onRefreshState={fetchState}
        onToggleTheme={() => setDarkMode((d) => !d)}
        onOpenOmniDoctor={() => setDoctorOpen(true)}
      />

      <WorkspaceInspectorModal
        open={diskInspectorOpen}
        initialDir={diskInspectorDir}
        onClose={() => setDiskInspectorOpen(false)}
      />

      <OmniDoctorModal
        isOpen={doctorOpen}
        onClose={() => setDoctorOpen(false)}
        activeEdition="windows_full"
        onNavigateToTab={handleNavigate}
      />
    </div>
    </AppErrorBoundary>
  );
}
