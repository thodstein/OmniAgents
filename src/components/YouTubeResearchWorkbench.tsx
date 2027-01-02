import React, { useState } from 'react';
import {
  Check,
  Copy,
  DollarSign,
  MessageSquareText,
  Play,
  Send,
  Sparkles,
  Target,
  TrendingUp,
  Video,
  Workflow,
} from 'lucide-react';
import { apiPost } from '../api/client';

type YtToolId =
  | 'yt_niche_find'
  | 'yt_niche_validate'
  | 'yt_outlier_analyze'
  | 'yt_comment_mine'
  | 'yt_packaging_generate'
  | 'yt_revenue_sponsors';

interface Props {
  onSendToAgent?: (prompt: string) => void;
  onPlanInOrchestrator?: (prompt: string) => void;
}

const TOOL_TABS: Array<{
  id: YtToolId;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'yt_niche_find', label: 'Поиск ниш', desc: 'Спрос, конкуренция и RPM подниш', icon: Target },
  { id: 'yt_niche_validate', label: 'Валидатор', desc: 'Скоринг готовности ниши к запуску', icon: Check },
  { id: 'yt_outlier_analyze', label: 'Выбросы 2x–22x', desc: 'Медиана канала и прорывные темы', icon: TrendingUp },
  { id: 'yt_comment_mine', label: 'Comment Mining', desc: 'Вопросы, боли и запросы зрителей', icon: MessageSquareText },
  { id: 'yt_packaging_generate', label: 'Упаковка CTR', desc: 'Заголовки 45–68 симв. и превью', icon: Sparkles },
  { id: 'yt_revenue_sponsors', label: 'Монетизация', desc: 'Оценка AdSense и спонсоров', icon: DollarSign },
];

export const YouTubeResearchWorkbench: React.FC<Props> = ({
  onSendToAgent,
  onPlanInOrchestrator,
}) => {
  const [tool, setTool] = useState<YtToolId>('yt_niche_find');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const [lastBlake3, setLastBlake3] = useState<string>('');

  // Inputs per tool
  const [topic, setTopic] = useState('AI-агенты и локальные LLM');
  const [limit, setLimit] = useState(5);

  const [nicheName, setNicheName] = useState('Локальные AI-агенты на Windows');
  const [avgViews, setAvgViews] = useState(38000);
  const [activeChannels, setActiveChannels] = useState(14);
  const [estimatedRpm, setEstimatedRpm] = useState(11.5);
  const [medianChannelAgeMonths, setMedianChannelAgeMonths] = useState(9);

  const [channelTitle, setChannelTitle] = useState('IndieAgentLab');
  const [videosText, setVideosText] = useState(
    'How I replaced 5 SaaS tools with local AI agents | 84000\nWeekly dev log 12 | 6200\nWeekly dev log 11 | 5400\nWeekly dev log 10 | 5900\nLocal Ollama vs Cloud API benchmark | 41000',
  );

  const [commentsText, setCommentsText] = useState(
    'How do you run this completely offline on Windows 11?\nThe API costs got way too expensive for me.\nPlease make a full step-by-step guide with templates!\nDoes this break when switching between Ollama and Claude?',
  );

  const [pkgTopic, setPkgTopic] = useState('Локальные AI-агенты без облака');
  const [pkgAudience, setPkgAudience] = useState('инди-разработчики и инженеры');

  const [revViews, setRevViews] = useState(120000);
  const [revRpm, setRevRpm] = useState(9.5);
  const [revSponsorships, setRevSponsorships] = useState(2);

  const buildArgs = (): Record<string, unknown> => {
    switch (tool) {
      case 'yt_niche_find':
        return { topic: topic.trim(), limit };
      case 'yt_niche_validate':
        return {
          niche: nicheName.trim(),
          avgViews,
          activeChannels,
          estimatedRpm,
          medianChannelAgeMonths,
        };
      case 'yt_outlier_analyze': {
        const videos = videosText
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line, i) => {
            const [t, v] = line.split('|');
            return {
              title: (t || `Видео ${i + 1}`).trim(),
              views: Math.max(0, Number(String(v || '0').replace(/[^\d]/g, '')) || 0),
              publishedAt: `2026-${String(Math.max(1, 12 - (i % 6))).padStart(2, '0')}-01`,
            };
          });
        return { channelTitle: channelTitle.trim(), videos };
      }
      case 'yt_comment_mine':
        return {
          comments: commentsText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean),
        };
      case 'yt_packaging_generate':
        return { topic: pkgTopic.trim(), audience: pkgAudience.trim() };
      case 'yt_revenue_sponsors':
        return {
          monthlyViews: revViews,
          nicheRpmUsd: revRpm,
          sponsorshipsPerMonth: revSponsorships,
          niche: topic.trim(),
        };
    }
  };

  const handleRun = async () => {
    setBusy(true);
    setError(null);
    try {
      const resp = await apiPost<{
        result?: { data?: Record<string, unknown>; blake3?: string };
      }>('/api/mcp/invoke', {
        serverId: 'omni-youtube-research-mcp',
        toolName: tool,
        args: buildArgs(),
      });
      setResult(resp.result?.data ?? null);
      setLastBlake3(resp.result?.blake3 ?? '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось выполнить инструмент YouTube Research');
    } finally {
      setBusy(false);
    }
  };

  const serialized = result ? JSON.stringify(result, null, 2) : '';

  const handleCopy = async () => {
    if (!serialized) return;
    await navigator.clipboard.writeText(serialized);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const buildAgentPrompt = () =>
    `На основе офлайн-результата TubeLabHQ (${tool}) разбери данные и составь конкретный план действий на 30 дней:\n\n${serialized.slice(0, 1800)}`;

  return (
    <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Video className="w-4 h-4 text-rose-500 shrink-0" />
            YouTube Research Lab (TubeLabHQ)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Локальный офлайн-модуль · omni-youtube-research-mcp · 6 инструментов без внешних API-ключей
          </p>
        </div>
        <button
          type="button"
          onClick={handleRun}
          disabled={busy}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
        >
          <Play className="w-3.5 h-3.5" />
          {busy ? 'Расчёт…' : 'Запустить анализ'}
        </button>
      </div>

      {/* Interactive Tool Tabs */}
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Инструменты YouTube Research">
        {TOOL_TABS.map((t) => {
          const Icon = t.icon;
          const active = tool === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTool(t.id);
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-blue-500'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Split Workspace: Typed Form + Live Result */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 space-y-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {TOOL_TABS.find((t) => t.id === tool)?.desc}
          </div>

          {tool === 'yt_niche_find' && (
            <div className="space-y-3">
              <label className="block space-y-1 text-xs">
                <span className="text-slate-700 dark:text-slate-300 font-medium">Тематика / запрос</span>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="block space-y-1 text-xs">
                <span className="text-slate-700 dark:text-slate-300 font-medium">Количество подниш</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value) || 3)}
                  className="w-full px-3 py-2 font-mono tabular-nums rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </label>
            </div>
          )}

          {tool === 'yt_niche_validate' && (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="col-span-2 space-y-1">
                <span className="text-slate-700 dark:text-slate-300 font-medium">Название ниши</span>
                <input
                  type="text"
                  value={nicheName}
                  onChange={(e) => setNicheName(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-700 dark:text-slate-300 font-medium">Ср. просмотры</span>
                <input
                  type="number"
                  value={avgViews}
                  onChange={(e) => setAvgViews(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 font-mono tabular-nums rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-700 dark:text-slate-300 font-medium">Активных каналов</span>
                <input
                  type="number"
                  value={activeChannels}
                  onChange={(e) => setActiveChannels(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 font-mono tabular-nums rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-700 dark:text-slate-300 font-medium">RPM ($)</span>
                <input
                  type="number"
                  step="0.5"
                  value={estimatedRpm}
                  onChange={(e) => setEstimatedRpm(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 font-mono tabular-nums rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-700 dark:text-slate-300 font-medium">Возраст лидеров (мес)</span>
                <input
                  type="number"
                  value={medianChannelAgeMonths}
                  onChange={(e) => setMedianChannelAgeMonths(Number(e.target.value) || 1)}
                  className="w-full px-3 py-2 font-mono tabular-nums rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
                />
              </label>
            </div>
          )}

          {tool === 'yt_outlier_analyze' && (
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-slate-700 dark:text-slate-300 font-medium">Канал</span>
                <input
                  type="text"
                  value={channelTitle}
                  onChange={(e) => setChannelTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-700 dark:text-slate-300 font-medium">
                  Видео (по строке: «Название | просмотры»)
                </span>
                <textarea
                  rows={6}
                  value={videosText}
                  onChange={(e) => setVideosText(e.target.value)}
                  className="w-full px-3 py-2 font-mono text-[11px] rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
                />
              </label>
            </div>
          )}

          {tool === 'yt_comment_mine' && (
            <label className="block space-y-1 text-xs">
              <span className="text-slate-700 dark:text-slate-300 font-medium">
                Комментарии зрителей (по одному на строку)
              </span>
              <textarea
                rows={7}
                value={commentsText}
                onChange={(e) => setCommentsText(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
              />
            </label>
          )}

          {tool === 'yt_packaging_generate' && (
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-slate-700 dark:text-slate-300 font-medium">Тема ролика</span>
                <input
                  type="text"
                  value={pkgTopic}
                  onChange={(e) => setPkgTopic(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-700 dark:text-slate-300 font-medium">Целевая аудитория</span>
                <input
                  type="text"
                  value={pkgAudience}
                  onChange={(e) => setPkgAudience(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
                />
              </label>
            </div>
          )}

          {tool === 'yt_revenue_sponsors' && (
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="col-span-2 space-y-1">
                <span className="text-slate-700 dark:text-slate-300 font-medium">Ниша канала</span>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full px-3 py-2 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-700 dark:text-slate-300 font-medium">Просмотры / мес</span>
                <input
                  type="number"
                  value={revViews}
                  onChange={(e) => setRevViews(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 font-mono tabular-nums rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-700 dark:text-slate-300 font-medium">RPM ($)</span>
                <input
                  type="number"
                  step="0.5"
                  value={revRpm}
                  onChange={(e) => setRevRpm(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 font-mono tabular-nums rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
                />
              </label>
              <label className="col-span-2 space-y-1">
                <span className="text-slate-700 dark:text-slate-300 font-medium">Спонсорских интеграций / мес</span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={revSponsorships}
                  onChange={(e) => setRevSponsorships(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 font-mono tabular-nums rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700"
                />
              </label>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-md border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
        </div>

        {/* Result Pane */}
        <div className="lg:col-span-7 space-y-3">
          {!result && !busy && (
            <div className="p-8 rounded-md border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
              <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Готово к локальному расчёту
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Задайте параметры слева и нажмите «Запустить анализ». Расчёт выполняется офлайн внутри проекта.
              </p>
            </div>
          )}

          {busy && (
            <div className="space-y-2 animate-pulse" aria-busy="true">
              <div className="h-8 rounded bg-slate-200/70 dark:bg-slate-800/60" />
              <div className="h-44 rounded bg-slate-200/50 dark:bg-slate-800/40" />
            </div>
          )}

          {result && !busy && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span>
                  {tool}
                  {lastBlake3 ? ` · blake3 ${lastBlake3.slice(0, 12)}` : ''}
                </span>
                <div className="flex items-center gap-1.5 font-sans">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500 whitespace-nowrap shrink-0"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    {copied ? 'Скопировано' : 'Копировать'}
                  </button>
                  {onSendToAgent && (
                    <button
                      type="button"
                      onClick={() => onSendToAgent(buildAgentPrompt())}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500 whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3 h-3" />
                      В агенты
                    </button>
                  )}
                  {onPlanInOrchestrator && (
                    <button
                      type="button"
                      onClick={() => onPlanInOrchestrator(buildAgentPrompt())}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500 whitespace-nowrap shrink-0"
                    >
                      <Workflow className="w-3 h-3" />
                      В DAG
                    </button>
                  )}
                </div>
              </div>
              <pre className="p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-800 dark:text-slate-200 overflow-auto max-h-[380px] whitespace-pre-wrap">
                {serialized}
              </pre>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
