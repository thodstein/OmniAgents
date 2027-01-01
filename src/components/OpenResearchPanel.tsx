import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Download,
  ExternalLink,
  FileText,
  GitBranch,
  Layers,
  Play,
  Presentation,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiGet, apiPost } from '../api/client';
import type { OpenResearchDossier, OpenResearchMode, OpenResearchStreamEvent } from '../engine/open_research';
import { ExplainDisclosure } from './ExplainDisclosure';

interface HistoryItem {
  id: string;
  topic: string;
  mode: OpenResearchMode;
  createdAt: string;
  totalSources: number;
  citationCoveragePct: number;
  diskPath: string;
  blake3: string;
}

interface Props {
  privacyScope: string;
  onRefresh: () => Promise<void>;
  onLinkToAst?: (dossierId: string, topic: string) => void;
  initialTopic?: string;
}

export const OpenResearchPanel: React.FC<Props> = ({ privacyScope, onRefresh, onLinkToAst, initialTopic }) => {
  const [topic, setTopic] = useState(initialTopic?.trim() || 'Rust BLAKE3 CAS rollback architecture');
  const [mode, setMode] = useState<OpenResearchMode>('deep_academic_code');
  const [depth, setDepth] = useState<2 | 3>(2);
  const [customUrlsText, setCustomUrlsText] = useState('');
  const [showCustomUrls, setShowCustomUrls] = useState(false);

  const [running, setRunning] = useState(false);
  const [streamEvents, setStreamEvents] = useState<OpenResearchStreamEvent[]>([]);
  const [dossier, setDossier] = useState<OpenResearchDossier | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [activeSubTab, setActiveSubTab] = useState<'report' | 'sources' | 'graph' | 'gaps'>('report');
  const [promoteMsg, setPromoteMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  const loadHistory = async () => {
    try {
      const res = await apiGet<{ dossiers: HistoryItem[] }>('/api/research/openresearch/history');
      setHistory(res.dossiers);
      if (!dossier && res.dossiers.length > 0) {
        const latest = await apiGet<OpenResearchDossier>(`/api/research/openresearch/dossier?id=${encodeURIComponent(res.dossiers[0].id)}`);
        setDossier(latest);
      }
    } catch {
      // ignore initial history load issue
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  useEffect(() => {
    if (initialTopic && initialTopic.trim()) {
      setTopic(initialTopic.trim());
    }
  }, [initialTopic]);

  const handleRun = async (e?: React.FormEvent, overrideTopic?: string) => {
    if (e) e.preventDefault();
    const targetTopic = (overrideTopic ?? topic).trim();
    if (!targetTopic) {
      setErrorMsg('Введите тему исследования');
      return;
    }
    setTopic(targetTopic);
    setRunning(true);
    setStreamEvents([]);
    setErrorMsg(null);
    setPromoteMsg(null);
    try {
      const customUrls = customUrlsText
        .split(/\r?\n|,/)
        .map((s) => s.trim())
        .filter((s) => /^https?:\/\//i.test(s));

      const resp = await fetch('/api/research/openresearch/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ topic: targetTopic, mode, depth, customUrls }),
      });

      if (!resp.ok || !resp.body) {
        const res = await apiPost<OpenResearchDossier>('/api/research/openresearch/run', {
          topic: targetTopic,
          mode,
          depth,
          customUrls,
        });
        setDossier(res);
      } else {
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let finalDossier: OpenResearchDossier | null = null;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            const dataLine = frame
              .split('\n')
              .find((l) => l.startsWith('data:'));
            if (!dataLine) continue;
            try {
              const ev = JSON.parse(dataLine.slice(5).trim()) as OpenResearchStreamEvent;
              if (ev.type === 'error') throw new Error(ev.message);
              setStreamEvents((prev) => [...prev.slice(-19), ev]);
              if (ev.type === 'done' && ev.dossier) {
                finalDossier = ev.dossier;
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && parseErr.message && !parseErr.message.includes('JSON')) {
                throw parseErr;
              }
            }
          }
        }
        if (finalDossier) {
          setDossier(finalDossier);
        } else {
          const res = await apiPost<OpenResearchDossier>('/api/research/openresearch/run', {
            topic: targetTopic,
            mode,
            depth,
            customUrls,
          });
          setDossier(res);
        }
      }
      setActiveSubTab('report');
      await loadHistory();
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setRunning(false);
    }
  };

  const handleLoadSaved = async (id: string) => {
    setErrorMsg(null);
    setPromoteMsg(null);
    try {
      const res = await apiGet<OpenResearchDossier>(`/api/research/openresearch/dossier?id=${encodeURIComponent(id)}`);
      setDossier(res);
      setTopic(res.topic);
      setActiveSubTab('report');
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleDeleteSaved = async (id: string) => {
    setErrorMsg(null);
    try {
      const resp = await fetch(`/api/research/openresearch/dossier?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = (await resp.json()) as { dossiers?: HistoryItem[]; error?: string };
      if (!resp.ok) {
        throw new Error(data.error || `Не удалось удалить досье (HTTP ${resp.status})`);
      }
      if (data.dossiers) setHistory(data.dossiers);
      if (dossier?.id === id) setDossier(null);
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handlePromote = async (target: 'skill' | 'slides' | 'worker') => {
    if (!dossier) return;
    setPromoteMsg(null);
    setErrorMsg(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        message: string;
        pptxBase64?: string;
        filename?: string;
      }>('/api/research/openresearch/promote', { dossierId: dossier.id, target });
      setPromoteMsg(res.message);
      if (target === 'slides' && res.pptxBase64) {
        const raw = atob(res.pptxBase64);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        const blob = new Blob([bytes], {
          type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = res.filename || 'OpenResearch-Deck.pptx';
        a.click();
        URL.revokeObjectURL(url);
      }
      await onRefresh();
    } catch (err) {
      setErrorMsg((err as Error).message);
    }
  };

  const handleExportPdf = async () => {
    if (!dossier) return;
    setPdfBusy(true);
    setErrorMsg(null);
    try {
      const typstSrc = [
        `= OpenResearch: ${dossier.topic}`,
        `Mode: ${dossier.mode} · Sources: ${dossier.metrics.totalSources} · Coverage: ${dossier.metrics.citationCoveragePct}%`,
        '',
        '== Verified Claims',
        ...dossier.claims.map((c, idx) => `${idx + 1}. ${c.statement} [${c.evidenceGrade}]`),
        '',
        '== Top Sources',
        ...dossier.sources.slice(0, 6).map((s) => `[${s.refNum}] ${s.title} (${s.engine})`),
      ].join('\n');
      const res = await apiPost<{ ok: boolean; pdfBase64?: string; pdfBytes: number; error?: string }>('/api/tools/typst', {
        source: typstSrc,
      });
      if (!res.ok || !res.pdfBase64) {
        throw new Error(res.error || 'Не удалось скомпилировать PDF');
      }
      const bytes = Uint8Array.from(atob(res.pdfBase64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${dossier.id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      setPromoteMsg(`PDF скомпилирован (${res.pdfBytes} Б) и скачан.`);
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border-2 border-indigo-200 dark:border-indigo-900/70 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles className="w-5 h-5 text-indigo-500" />
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              OpenResearch Frankenstein (STORM + GPT-Researcher + arXiv/OpenAlex/Crossref + Crawl4AI + D2)
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Итеративное исследование за 0 ₽: декомпозиция на 4–6 ракурсов, живой сбор по 7+ научным и кодовым API, глубокий crawl страниц с Anti-Injection, градация 1A–4 и сохранение досье на диск ({privacyScope})
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
          {[
            'Rust BLAKE3 CAS rollback architecture',
            'QLoRA 4-bit VRAM preemption RTX 3060',
            'CDP Set-of-Mark accessibility tree prompt injection',
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setTopic(preset)}
              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {preset.split(' ').slice(0, 3).join(' ')}
            </button>
          ))}
        </div>
      </div>

      <ExplainDisclosure
        compact
        title="Как устроен OpenResearch Frankenstein и чем он отличается от обычного поиска?"
        what="Склеивает воедино Stanford STORM (планирование ракурсов), OpenResearch/GPT-Researcher (синтез со сносками [1][2]), живые API arXiv/OpenAlex/Crossref/GitHub/crates.io/Wikipedia/HN, локальный Context7 BM25 + omni-rg, SSRF-безопасный скрапер (Crawl4AI + AdBlock) и D2 SVG граф связей."
        why="Вы получаете не набор разрозненных ссылок, а готовое проверенное досье на диске (.omni/research/), которое в 1 клик превращается в .pptx слайды, PDF, новый SKILL.md или задачу воркеру — и работает даже в AIRGAPPED_LOCAL_ONLY."
      />

      <form onSubmit={(e) => void handleRun(e)} className="space-y-2.5">
        <div className="flex flex-wrap gap-2.5">
          <input
            aria-label="Тема для OpenResearch Frankenstein"
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Введите инженерную, научную или архитектурную тему..."
            className="flex-1 min-w-[240px] px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          />
          <select
            aria-label="Режим OpenResearch"
            value={mode}
            onChange={(e) => setMode(e.target.value as OpenResearchMode)}
            className="px-2.5 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          >
            <option value="deep_academic_code">Deep Academic + Code</option>
            <option value="architecture_benchmarks">Architecture & Benchmarks</option>
            <option value="security_audit">Security & Red-Team Audit</option>
            <option value="airgapped_local_codebase">Airgapped Local Codebase</option>
          </select>
          <select
            aria-label="Глубина раундов OpenResearch"
            value={depth}
            onChange={(e) => setDepth(Number(e.target.value) === 3 ? 3 : 2)}
            className="px-2.5 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          >
            <option value={2}>2 раунда · 4 ракурса</option>
            <option value={3}>3 раунда · 6 ракурсов</option>
          </select>
          <button
            type="button"
            onClick={() => setShowCustomUrls((v) => !v)}
            className="px-3 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            {showCustomUrls ? 'Скрыть URL' : '+ Свои URL'}
          </button>
          <button
            type="submit"
            disabled={running}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Исследую источники...' : 'Запустить OpenResearch'}
          </button>
        </div>

        {showCustomUrls && (
          <textarea
            aria-label="Дополнительные публичные HTTPS URL для глубокого чтения"
            rows={2}
            value={customUrlsText}
            onChange={(e) => setCustomUrlsText(e.target.value)}
            placeholder="https://docs.rs/blake3/latest/blake3/ (по одному URL на строку)"
            className="w-full p-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          />
        )}
      </form>

      {errorMsg && (
        <div role="alert" className="p-3 rounded bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}
      {promoteMsg && (
        <div className="p-3 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">
          {promoteMsg}
        </div>
      )}
      {streamEvents.length > 0 && (
        <div className="p-3 rounded bg-slate-950 border border-slate-800 font-mono text-[11px] space-y-1 max-h-40 overflow-y-auto">
          <div className="text-[10px] text-indigo-400 font-semibold">
            {running ? 'Live SSE поток OpenResearch...' : `Поток OpenResearch завершён (${streamEvents.length} событий)`}
          </div>
          {streamEvents.map((ev, idx) => (
            <div key={`${ev.ts}-${idx}`} className="flex items-start gap-2 text-slate-300">
              <span className="text-slate-500 shrink-0">{ev.ts.slice(11, 19)}</span>
              <span className={ev.type === 'done' ? 'text-emerald-400 shrink-0' : ev.type === 'verify' ? 'text-sky-400 shrink-0' : 'text-indigo-300 shrink-0'}>
                [{ev.type}]
              </span>
              <span className="break-words">{ev.message}</span>
            </div>
          ))}
        </div>
      )}

      {dossier && (
        <div className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          {/* Metrics Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">Источники</div>
              <div className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {dossier.metrics.totalSources} ({dossier.metrics.academicSources} acad · {dossier.metrics.codeSources} code)
              </div>
            </div>
            <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">Citation Coverage</div>
              <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {dossier.metrics.citationCoveragePct}% · Trust {dossier.metrics.avgTrustScore}
              </div>
            </div>
            <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">STORM Ракурсы</div>
              <div className="font-mono font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                {dossier.subQueries.length} · {dossier.roundsCompleted} раунда
              </div>
            </div>
            <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">Щит и Crawl</div>
              <div className="font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                {dossier.metrics.deepCrawledPages} deep · {dossier.adTrackersBlocked} adblock · {dossier.promptInjectionsBlocked.length} inj
              </div>
            </div>
            <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">Режим сети</div>
              <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                {dossier.airgappedFallbackUsed ? 'LOCAL / OFFLINE' : `LIVE (${dossier.elapsedMs} мс)`}
              </div>
            </div>
            <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500">Файл на диске</div>
              <div className="font-mono text-[11px] text-blue-600 dark:text-blue-400 truncate" title={dossier.diskPath}>
                {dossier.diskPath ?? `.omni/research/${dossier.id}.md`}
              </div>
            </div>
          </div>

          {/* Sub-tabs + 1-Click Cross-App Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5 text-xs">
              {[
                { id: 'report', label: 'Отчёт и тезисы', icon: FileText },
                { id: 'sources', label: `Источники (${dossier.sources.length})`, icon: BookOpen },
                { id: 'graph', label: 'Граф связей (D2 SVG)', icon: GitBranch },
                { id: 'gaps', label: `Противоречия и Follow-up (${dossier.followUpQuestions.length})`, icon: Layers },
              ].map((t) => {
                const Icon = t.icon;
                const active = activeSubTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveSubTab(t.id as typeof activeSubTab)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium border ${
                      active
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 dark:bg-[#0B0F17] text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs">
              <a
                href={`/api/research/openresearch/dossier?id=${encodeURIComponent(dossier.id)}&format=md`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-mono"
              >
                <Download className="w-3.5 h-3.5" />
                .md
              </a>
              <button
                type="button"
                disabled={pdfBusy}
                onClick={() => void handleExportPdf()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-emerald-400 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950 font-mono"
              >
                <Download className="w-3.5 h-3.5" />
                {pdfBusy ? 'PDF...' : 'PDF (Typst)'}
              </button>
              <button
                type="button"
                onClick={() => void handlePromote('slides')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-blue-400 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950"
              >
                <Presentation className="w-3.5 h-3.5" />
                В OmniSlides (.pptx)
              </button>
              <button
                type="button"
                onClick={() => void handlePromote('skill')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-indigo-400 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                В Навыки (SKILL.md)
              </button>
              <button
                type="button"
                onClick={() => void handlePromote('worker')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium hover:opacity-90"
              >
                <Play className="w-3.5 h-3.5" />
                Запустить Воркера
              </button>
              {onLinkToAst && (
                <button
                  type="button"
                  onClick={() => onLinkToAst(dossier.id, dossier.topic)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-emerald-500 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  Связать с AST
                </button>
              )}
            </div>
          </div>

          {activeSubTab === 'report' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 space-y-3">
                <div className="p-3 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    STORM Декомпозиция ({dossier.subQueries.length} ракурсов)
                  </div>
                  {dossier.subQueries.map((sq) => (
                    <div key={sq.id} className="text-[11px] border-t border-slate-200 dark:border-slate-800 pt-1.5">
                      <div className="font-semibold text-indigo-600 dark:text-indigo-400">{sq.perspective}</div>
                      <div className="font-mono text-slate-600 dark:text-slate-400 truncate">{sq.subQuery}</div>
                    </div>
                  ))}
                </div>
                <div className="p-3 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Верифицированные тезисы (Citation Gate)
                  </div>
                  {dossier.claims.map((c) => (
                    <div key={c.id} className="text-xs border-t border-slate-200 dark:border-slate-800 pt-1.5 space-y-0.5">
                      <p className="text-slate-800 dark:text-slate-200 leading-relaxed">{c.statement}</p>
                      <div className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                        Сноски: {c.citationRefs.map((r) => `[${r}]`).join(' ') || 'локально'} · Grade {c.evidenceGrade} · {c.confidencePct}%
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <pre className="lg:col-span-7 p-3.5 rounded bg-slate-950 text-slate-100 border border-slate-800 font-mono text-[11px] leading-relaxed overflow-y-auto max-h-[420px] whitespace-pre-wrap">
                {dossier.markdownReport}
              </pre>
            </div>
          )}

          {activeSubTab === 'sources' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[420px] overflow-y-auto pr-1">
              {dossier.sources.map((src) => (
                <div
                  key={src.id}
                  className={`p-3 rounded border text-xs space-y-1.5 ${
                    src.retracted
                      ? 'bg-red-50 dark:bg-red-950/30 border-red-300 dark:border-red-900'
                      : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      [{src.refNum}] {src.title}
                    </span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
                      {src.engine} · {src.evidenceGrade}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-slate-500">
                    <span className="truncate">{src.url}</span>
                    {/^https?:\/\//i.test(src.url) && (
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Открыть источник ${src.refNum}`}
                        className="text-blue-600 dark:text-blue-400 shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{src.snippet}</p>
                  <div className="font-mono text-[10px] text-slate-500 flex flex-wrap gap-2">
                    <span>Trust: {src.trustScore}</span>
                    {src.doi && <span>DOI: {src.doi}</span>}
                    {src.arxivId && <span>arXiv: {src.arxivId}</span>}
                    {src.deepCrawled && <span className="text-emerald-600 dark:text-emerald-400">deep-crawled</span>}
                    {src.retracted && <span className="text-red-600 font-bold">RETRACTED (BLOCKED)</span>}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeSubTab === 'graph' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-8 p-3 rounded bg-white border border-slate-200 dark:border-slate-800 overflow-x-auto">
                <img
                  src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(dossier.d2GraphSvg)}`}
                  alt="D2 граф исследования OpenResearch"
                  className="max-w-full h-auto"
                />
              </div>
              <pre className="lg:col-span-4 p-3 rounded bg-slate-950 text-emerald-300 font-mono text-[11px] border border-slate-800 whitespace-pre-wrap">
                {dossier.d2GraphSource}
              </pre>
            </div>
          )}

          {activeSubTab === 'gaps' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-semibold text-slate-800 dark:text-slate-200">Обнаруженные пробелы и противоречия</div>
                <ul className="space-y-1.5 text-slate-600 dark:text-slate-400 list-disc pl-4">
                  {dossier.contradictionsAndGaps.map((g, idx) => (
                    <li key={idx}>{g}</li>
                  ))}
                </ul>
              </div>
              <div className="p-3.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-semibold text-slate-800 dark:text-slate-200">Кликабельные Follow-up углубления (Раунд +1)</div>
                <div className="space-y-1.5">
                  {dossier.followUpQuestions.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => void handleRun(undefined, q)}
                      className="w-full text-left p-2 rounded border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600 text-slate-700 dark:text-slate-300 flex items-center justify-between gap-2"
                    >
                      <span>{q}</span>
                      <RefreshCw className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Disk-persisted Dossier Library */}
      {history.length > 0 && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="text-[11px] font-mono text-slate-500">
            Сохранённые досье OpenResearch на диске (.omni/research/ · {history.length}):
          </div>
          <div className="flex flex-wrap gap-2">
            {history.slice(0, 6).map((h) => (
              <div
                key={h.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] text-xs"
              >
                <button
                  type="button"
                  onClick={() => void handleLoadSaved(h.id)}
                  className="font-medium text-slate-800 dark:text-slate-200 hover:text-indigo-500 truncate max-w-[220px]"
                  title={h.topic}
                >
                  {h.topic}
                </button>
                <span className="font-mono text-[10px] text-slate-500">({h.totalSources})</span>
                <button
                  type="button"
                  aria-label={`Удалить досье ${h.topic}`}
                  onClick={() => void handleDeleteSaved(h.id)}
                  className="text-slate-400 hover:text-red-500"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
