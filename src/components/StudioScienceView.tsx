import React, { useState } from 'react';
import { BookCheck, Box, Download, Film, Presentation, ShieldCheck } from 'lucide-react';
import { apiPost } from '../api/client';
import type { CitationVerificationResult, DeckMode, GeneratedDeck } from '../engine/distill_slides_science';
import type { FfmpegDryRunPlan, Mesh3dQaReport, MultiFormatPublication } from '../engine/research_qa_media';

const SAMPLE_ARTICLE = `Автономная инженерная ОС OmniAgents v8.1 объединяет Pure Rust ядро Контура 1 и изолированный Контур 2 на базе uv с жёстким потолком VRAM 5.2 ГБ для NVIDIA RTX 3060. Система дистилляции OmniDistill сохраняет верифицированные решения и пары исправлений ORPO в модель-независимом формате .omnidistill.zst, позволяя в один клик переобучать любую новую локальную модель при её замене. Модуль OmniSlides гарантирует стопроцентную дословную передачу текста статьи в нативный OOXML .pptx без обрезаний через Zero-Truncation Integrity Gate, автоматически рассчитывает карту яркости фона и накладывает адаптивный scrim до достижения контраста WCAG AAA. Научный контур OmniScience проверяет каждый DOI и PMID по открытым базам PubMed, OpenAlex и Crossref, блокируя галлюцинации и отозванные публикации.`;

export const StudioScienceView: React.FC = () => {
  // OmniSlides state
  const [articleText, setArticleText] = useState(SAMPLE_ARTICLE);
  const [mode, setMode] = useState<DeckMode>('verbatim_100');
  const [bgHex, setBgHex] = useState('#1E3A5F');
  const [deckData, setDeckData] = useState<{
    deck: GeneratedDeck;
    pptx: { base64: string; bytes: number; blake3: string };
    multiFormat?: MultiFormatPublication;
    sourceUrl?: string;
    sourceTitle?: string;
    injectionsBlocked?: string[];
  } | null>(null);
  const [slidesError, setSlidesError] = useState<string | null>(null);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [slidesBusy, setSlidesBusy] = useState(false);

  // OmniScience & MedVerify Citation Gate state (live Crossref/PubMed/OpenAlex)
  const [doiInput, setDoiInput] = useState('10.1038/s41586-021-03819-2');
  const [doiBusy, setDoiBusy] = useState(false);
  const [doiError, setDoiError] = useState<string | null>(null);
  const [citations, setCitations] = useState<Array<CitationVerificationResult & {
    liveNetworkUsed?: boolean;
    httpStatus?: number;
    journalOrVenue?: string;
    year?: number;
    citationCount?: number;
    url?: string;
  }>>([]);

  // Stage A7: 3D GLB/meshopt + Blender 6-View QA & real local FFmpeg probe
  const [assetName, setAssetName] = useState('bodybuild_anatomy_v2.glb');
  const [wireframeMode, setWireframeMode] = useState(false);
  const [meshReport, setMeshReport] = useState<Mesh3dQaReport | null>(null);
  const [videoFile, setVideoFile] = useState('scrcpy_android_crash.mp4');
  const [videoCodec, setVideoCodec] = useState<'h264_nvenc' | 'hevc_nvenc'>('h264_nvenc');
  const [ffmpegPlan, setFfmpegPlan] = useState<(FfmpegDryRunPlan & {
    hostAvailable?: boolean;
    ffmpegVersion?: string;
    detectedEncoders?: string[];
    hwAccelNote?: string;
    requestedCodec?: string;
  }) | null>(null);

  const handleGenerateSlides = async (e: React.FormEvent) => {
    e.preventDefault();
    setSlidesBusy(true);
    setSlidesError(null);
    try {
      const verifiedDois = citations.filter((c) => c.verified).map((c) => `${c.identifier} [${c.evidenceGrade}]`);
      const res = await apiPost<{
        deck: GeneratedDeck;
        pptx: { base64: string; bytes: number; blake3: string };
        multiFormat?: MultiFormatPublication;
        sourceUrl?: string;
        sourceTitle?: string;
        injectionsBlocked?: string[];
      }>('/api/slides/generate', {
        articleText,
        mode,
        bgHex,
        citations: verifiedDois,
      });
      setDeckData(res);
      setActiveSlideIdx(0);
    } catch (err) {
      setSlidesError((err as Error).message);
    } finally {
      setSlidesBusy(false);
    }
  };

  const triggerTextDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPptx = () => {
    if (!deckData) return;
    const raw = atob(deckData.pptx.base64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `OmniSlides-${deckData.deck.mode}-${deckData.pptx.blake3.slice(0, 8)}.pptx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleVerifyDoi = async (identifierToCheck?: string) => {
    const target = identifierToCheck ?? doiInput;
    setDoiBusy(true);
    setDoiError(null);
    try {
      const res = await apiPost<CitationVerificationResult & {
        liveNetworkUsed?: boolean;
        httpStatus?: number;
        journalOrVenue?: string;
        year?: number;
        citationCount?: number;
        url?: string;
      }>('/api/science/verify-citation', { identifier: target });
      setCitations((prev) => [res, ...prev.filter((c) => c.identifier !== res.identifier)]);
    } catch (err) {
      setDoiError((err as Error).message);
    } finally {
      setDoiBusy(false);
    }
  };

  const handleAnalyze3d = async () => {
    const res = await apiPost<Mesh3dQaReport>('/api/media/3d-analyze', { assetName, triangles: 42800 });
    setMeshReport(res);
  };

  const handleFfmpegDryRun = async () => {
    const res = await apiPost<FfmpegDryRunPlan & {
      hostAvailable?: boolean;
      ffmpegVersion?: string;
      detectedEncoders?: string[];
      hwAccelNote?: string;
      requestedCodec?: string;
    }>('/api/media/ffmpeg-dryrun', { inputFile: videoFile, codec: videoCodec });
    setFfmpegPlan(res);
  };

  const currentSlide = deckData?.deck.slides[activeSlideIdx];

  return (
    <div className="space-y-8">
      {/* 1. OmniSlides & Deck Studio (Verbatim 100% vs Condensed Executive + Native .pptx + Multi-Format Publishing) */}
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Студия презентаций OmniSlides (OOXML .pptx · Typst .typ · HTML5 · Audio Briefing)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Zero-Truncation Integrity Gate, адаптивный scrim WCAG AA/AAA, D2 SVG и Multi-Format Publishing из одного источника
            </p>
          </div>
          {deckData && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPptx}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                .pptx ({deckData.pptx.bytes} Б)
              </button>
              {deckData.multiFormat && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      triggerTextDownload(
                        deckData.multiFormat!.typstSource,
                        `OmniSlides-${deckData.deck.mode}.typ`,
                        'text/plain;charset=utf-8',
                      )
                    }
                    className="px-2.5 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    Typst .typ
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerTextDownload(
                        deckData.multiFormat!.revealHtml,
                        `OmniSlides-${deckData.deck.mode}.html`,
                        'text/html;charset=utf-8',
                      )
                    }
                    className="px-2.5 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    HTML5 Reveal
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerTextDownload(
                        deckData.multiFormat!.audioBriefingScript,
                        `OmniBriefing-Audio.txt`,
                        'text/plain;charset=utf-8',
                      )
                    }
                    className="px-2.5 py-2 text-xs font-mono rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    Audio Script
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <form onSubmit={handleGenerateSlides} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-3">
            <div>
              <label htmlFor="slides-article" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Исходная статья / материал (живой https:// URL, Markdown или текст)
              </label>
              <textarea
                id="slides-article"
                rows={6}
                value={articleText}
                onChange={(e) => setArticleText(e.target.value)}
                placeholder="Вставьте текст статьи или публичный URL https://example.com..."
                className="w-full p-3 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
              {slidesError && (
                <div role="alert" className="mt-2 p-2.5 rounded bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
                  {slidesError}
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="slides-mode" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Режим генерации
                </label>
                <select
                  id="slides-mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as DeckMode)}
                  className="w-full px-2.5 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="verbatim_100">Verbatim 100% (без правок)</option>
                  <option value="condensed_executive">Condensed Executive</option>
                </select>
              </div>
              <div>
                <label htmlFor="slides-bg" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Цвет фона (WCAG Scrim)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="slides-bg"
                    type="color"
                    value={bgHex}
                    onChange={(e) => setBgHex(e.target.value)}
                    className="h-9 w-12 rounded border border-slate-300 dark:border-slate-700 bg-transparent cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-600 dark:text-slate-400">{bgHex}</span>
                </div>
              </div>
            </div>
            <button
              type="submit"
              disabled={slidesBusy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700"
            >
              <Presentation className="w-4 h-4" />
              {slidesBusy ? 'Сборка .pptx...' : 'Собрать презентацию и проверить WCAG'}
            </button>
          </div>

          <div className="lg:col-span-7 space-y-3">
            {currentSlide && deckData ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                  <span className={deckData.deck.zeroTruncationGatePassed ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-red-600'}>
                    Zero-Truncation Gate: {deckData.deck.zeroTruncationGatePassed ? 'PASSED' : 'FAIL'} · Точность: {deckData.deck.fidelityPct}% ({deckData.deck.deckWordCount}/{deckData.deck.sourceWordCount} слов)
                  </span>
                  <span className="text-slate-500">
                    WCAG {currentSlide.wcagGrade} ({currentSlide.wcagContrastRatio}:1) · Scrim {Math.round(currentSlide.scrimOpacity * 100)}%
                  </span>
                </div>

                {deckData.sourceUrl && (
                  <div className="p-2 rounded bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-[11px] font-mono text-blue-800 dark:text-blue-200">
                    Загружено с URL: {deckData.sourceUrl} ({deckData.sourceTitle || 'без заголовка'}) · Заблокировано prompt-инъекций: {deckData.injectionsBlocked?.length ?? 0}
                  </div>
                )}

                {/* Live Adaptive Background + Scrim Slide Canvas */}
                <div
                  className="relative rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 min-h-[220px] p-6 flex flex-col justify-between"
                  style={{ backgroundColor: currentSlide.backgroundHex }}
                >
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{ backgroundColor: `rgba(0,0,0,${currentSlide.scrimOpacity})` }}
                  />
                  <div className="relative z-10 space-y-3">
                    <div className="flex items-center justify-between text-xs font-mono text-slate-300">
                      <span>Слайд {currentSlide.index} / {deckData.deck.slides.length}</span>
                      <span>{currentSlide.partLabel || 'Executive'}</span>
                    </div>
                    <h3 className="text-lg font-bold text-white">{currentSlide.title}</h3>
                    <p className="text-sm leading-relaxed text-slate-100 whitespace-pre-line">
                      {currentSlide.bodyText}
                    </p>
                  </div>
                  <div className="relative z-10 pt-4 mt-4 border-t border-white/15 flex items-center justify-between text-xs text-slate-300">
                    <span>{currentSlide.citations.length ? `DOI: ${currentSlide.citations.join(' · ')}` : 'Grounded Deck Mode · OmniSlides v8.1'}</span>
                    <span className="font-mono">BLAKE3 {deckData.pptx.blake3.slice(0, 10)}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex gap-1.5">
                    {deckData.deck.slides.map((s, idx) => (
                      <button
                        key={s.index}
                        type="button"
                        onClick={() => setActiveSlideIdx(idx)}
                        className={`px-2.5 py-1 text-xs font-mono rounded border ${
                          idx === activeSlideIdx
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {s.index}
                      </button>
                    ))}
                  </div>
                  <span className="text-xs text-slate-500">{currentSlide.speakerNotes}</span>
                </div>

                {/* Native React D2 Architecture Diagram SVG */}
                <div className="pt-2">
                  <div className="text-xs text-slate-500 mb-1.5">Векторная схема конвейера (omni-diagram-mcp / D2 SVG)</div>
                  <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#0B0F17] p-2">
                    <svg viewBox="0 0 680 110" className="w-full h-24" role="img" aria-label="Схема конвейера OmniSlides">
                      <defs>
                        <marker id="d2-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                          <path d="M 0 1 L 10 5 L 0 9 z" fill="#3B82F6" />
                        </marker>
                      </defs>
                      {[
                        'Статья Ingest',
                        deckData.deck.mode === 'verbatim_100' ? 'Verbatim 100%' : 'Executive',
                        `WCAG ${currentSlide.wcagGrade}`,
                        'OOXML .pptx',
                        'APK Remote',
                      ].map((label, i, arr) => {
                        const x = 16 + i * 134;
                        return (
                          <g key={label}>
                            <rect x={x} y={27} width={112} height={54} rx={8} fill="#111827" stroke="#334155" strokeWidth={1.5} />
                            <text x={x + 56} y={58} fill="#F1F5F9" fontSize="11" textAnchor="middle">{label}</text>
                            {i < arr.length - 1 && (
                              <line x1={x + 112} y1={54} x2={x + 130} y2={54} stroke="#3B82F6" strokeWidth={2} markerEnd="url(#d2-arrow)" />
                            )}
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>
              </>
            ) : (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                  Нажмите «Собрать презентацию и проверить WCAG» для генерации слайдов и нативного .pptx
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Поддерживается 100% дословная автопагинация без обрезания и проверка контраста WCAG AA/AAA
                </p>
              </div>
            )}
          </div>
        </form>
      </section>

      {/* 2. OmniScience & MedVerify: Evidence Grading 1A-4 & Citation/Retraction Gate */}
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              OmniScience &amp; MedVerify: Грейдинг <span className="whitespace-nowrap">1A–4</span> и Анти-галлюцинаторный Citation Gate
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              PubMed · Europe PMC · Semantic Scholar · OpenAlex · Crossref DOI · Cochrane · OpenFDA · ГРЛС (0 ₽ на API)
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setDoiInput('10.1038/s41586-021-03819-2');
                handleVerifyDoi('10.1038/s41586-021-03819-2');
              }}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Валидный DOI (1A)
            </button>
            <button
              type="button"
              onClick={() => {
                setDoiInput('10.9999/fake-hallucinated-2026');
                handleVerifyDoi('10.9999/fake-hallucinated-2026');
              }}
              className="px-2.5 py-1 rounded border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950"
            >
              Тест фейкового DOI
            </button>
            <button
              type="button"
              onClick={() => {
                setDoiInput('10.1016/S0140-6736(97)11096-0');
                handleVerifyDoi('10.1016/S0140-6736(97)11096-0');
              }}
              className="px-2.5 py-1 rounded border border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950"
            >
              Тест отозванной статьи
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            aria-label="DOI или PMID для проверки Citation Gate"
            type="text"
            value={doiInput}
            onChange={(e) => setDoiInput(e.target.value)}
            placeholder="Введите DOI (10.xxxx/...) или PMID:..."
            className="flex-1 px-3 py-2 text-sm font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            disabled={doiBusy}
            onClick={() => handleVerifyDoi()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <BookCheck className="w-4 h-4" />
            {doiBusy ? 'Запрос к API…' : 'Проверить DOI / Ретракции'}
          </button>
        </div>

        {doiError && (
          <div role="alert" className="p-3 rounded bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
            {doiError}
          </div>
        )}

        {citations.length > 0 && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {citations.map((c) => (
              <div key={c.identifier} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="flex flex-wrap items-center gap-2 font-mono">
                    <ShieldCheck className={`w-4 h-4 ${c.verified ? 'text-emerald-600' : 'text-red-600'}`} />
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{c.identifier}</span>
                    <span className="text-slate-400">·</span>
                    <span className={c.verified ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-red-600 dark:text-red-400 font-semibold'}>
                      {c.retracted ? 'ОТОЗВАНА (RETRACTED)' : c.verified ? `Уровень ${c.evidenceGrade}` : 'ЗАБЛОКИРОВАНО'}
                    </span>
                    {c.httpStatus !== undefined && (
                      <span className="text-slate-500">HTTP {c.httpStatus}</span>
                    )}
                    {c.liveNetworkUsed && (
                      <span className="text-emerald-700 dark:text-emerald-400">LIVE</span>
                    )}
                  </div>
                  <div className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">{c.title}</div>
                  {(c.journalOrVenue || c.year || c.citationCount !== undefined) && (
                    <div className="text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                      {[c.journalOrVenue, c.year, c.citationCount !== undefined ? `цитирований: ${c.citationCount}` : null].filter(Boolean).join(' · ')}
                    </div>
                  )}
                  <div className="text-slate-500 dark:text-slate-400">{c.reason}</div>
                </div>
                <span className="font-mono text-slate-400 shrink-0">{c.source}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Stage A7: OmniMedia 3D (GLB meshopt + Blender 6-View QA) & FFmpeg NVENC RTX 3060 dryRun */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Box className="w-4 h-4 text-blue-600" />
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  3D CAD / GLB Studio (truck · meshopt · Blender 6 ракурсов)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Валидация и оптимизация мешей для Android и BodyBuildHealth (≤ 5.2 ГБ VRAM)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setWireframeMode((w) => !w)}
              className="px-2.5 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0"
            >
              {wireframeMode ? 'Solid View' : 'Wireframe'}
            </button>
          </div>

          <div className="flex gap-2">
            <input
              aria-label="Имя 3D GLB ассета"
              type="text"
              value={assetName}
              onChange={(e) => setAssetName(e.target.value)}
              className="flex-1 px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={handleAnalyze3d}
              className="px-3.5 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              Оптимизировать meshopt
            </button>
          </div>

          {/* Interactive SVG Isometric 3D Turntable Preview */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-[#0B0F17] p-3 flex items-center justify-between gap-4">
            <svg viewBox="0 0 180 120" className="w-40 h-28 shrink-0" role="img" aria-label="Предпросмотр 3D меша">
              <polygon
                points="90,14 148,44 90,74 32,44"
                fill={wireframeMode ? 'none' : '#1E3A8A'}
                stroke="#60A5FA"
                strokeWidth="1.5"
              />
              <polygon
                points="32,44 90,74 90,112 32,82"
                fill={wireframeMode ? 'none' : '#172554'}
                stroke="#3B82F6"
                strokeWidth="1.5"
              />
              <polygon
                points="148,44 90,74 90,112 148,82"
                fill={wireframeMode ? 'none' : '#1E40AF'}
                stroke="#93C5FD"
                strokeWidth="1.5"
              />
              {wireframeMode && (
                <>
                  <line x1="90" y1="14" x2="90" y2="112" stroke="#38BDF8" strokeDasharray="3 2" strokeWidth="1" />
                  <line x1="32" y1="44" x2="148" y2="82" stroke="#38BDF8" strokeDasharray="3 2" strokeWidth="1" />
                </>
              )}
            </svg>
            <div className="text-xs space-y-1 text-slate-300 font-mono">
              {meshReport ? (
                <>
                  <div className="text-emerald-400 font-semibold">
                    {meshReport.vlmVisualVerdict} · Сжатие meshopt -{meshReport.compressionPct}%
                  </div>
                  <div>Размер: {meshReport.originalKb} КБ → {meshReport.meshoptKb} КБ</div>
                  <div>Треугольники: {meshReport.triangles.toLocaleString()} · VRAM: {meshReport.vramPeakMb} МБ</div>
                  <div className="text-slate-400 text-[11px]">{meshReport.viewsRendered.join(' · ')}</div>
                </>
              ) : (
                <div className="text-slate-400">
                  Нажмите «Оптимизировать meshopt» для расчёта квантования GLB и проверки 6 ракурсов Blender Bridge.
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4 text-emerald-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Видео и Аудио (FFmpeg NVENC RTX 3060 · dryRun · Contact-Sheets)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Обязательный dryRun до рендера, пост-гейт ffprobe, Contact-Sheets с таймкодами и EBU R128
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              aria-label="Видеофайл для FFmpeg NVENC"
              type="text"
              value={videoFile}
              onChange={(e) => setVideoFile(e.target.value)}
              className="flex-1 min-w-[160px] px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
            <select
              aria-label="Кодек NVIDIA NVENC"
              value={videoCodec}
              onChange={(e) => setVideoCodec(e.target.value as 'h264_nvenc' | 'hevc_nvenc')}
              className="px-2.5 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              <option value="h264_nvenc">h264_nvenc</option>
              <option value="hevc_nvenc">hevc_nvenc</option>
            </select>
            <button
              type="button"
              onClick={handleFfmpegDryRun}
              className="px-3.5 py-2 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 whitespace-nowrap shrink-0"
            >
              Собрать dryRun + Contact-Sheet
            </button>
          </div>

          {ffmpegPlan ? (
            <div className="space-y-2.5 text-xs">
              {ffmpegPlan.ffmpegVersion && (
                <div className="p-2.5 rounded bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200 space-y-0.5 font-mono text-[11px]">
                  <div>{ffmpegPlan.ffmpegVersion}</div>
                  {ffmpegPlan.detectedEncoders && ffmpegPlan.detectedEncoders.length > 0 && (
                    <div>Установленные кодеки: {ffmpegPlan.detectedEncoders.join(', ')}</div>
                  )}
                  {ffmpegPlan.hwAccelNote && (
                    <div className="font-sans text-slate-700 dark:text-slate-300">{ffmpegPlan.hwAccelNote}</div>
                  )}
                </div>
              )}
              <pre className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 font-mono text-[11px] overflow-x-auto text-slate-800 dark:text-slate-200">
                {ffmpegPlan.dryRunCommand}
              </pre>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ffmpegPlan.contactSheetFrames.map((fr) => (
                  <div key={fr.timecode} className="p-2 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                    <div className="font-mono font-semibold text-blue-600 dark:text-blue-400">{fr.timecode}</div>
                    <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">{fr.scene}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="p-5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
              Сформируйте безопасный FFmpeg NVENC dryRun-план и раскадровку Contact-Sheets с таймкодами.
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
