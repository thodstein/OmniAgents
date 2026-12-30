import React, { useState } from 'react';
import { BookCheck, Download, Presentation, ShieldCheck } from 'lucide-react';
import { apiPost } from '../api/client';
import type { CitationVerificationResult, DeckMode, GeneratedDeck } from '../engine/distill_slides_science';

const SAMPLE_ARTICLE = `Автономная инженерная ОС OmniAgents v8.1 объединяет Pure Rust ядро Контура 1 и изолированный Контур 2 на базе uv с жёстким потолком VRAM 5.2 ГБ для NVIDIA RTX 3060. Система дистилляции OmniDistill сохраняет верифицированные решения и пары исправлений ORPO в модель-независимом формате .omnidistill.zst, позволяя в один клик переобучать любую новую локальную модель при её замене. Модуль OmniSlides гарантирует стопроцентную дословную передачу текста статьи в нативный OOXML .pptx без обрезаний через Zero-Truncation Integrity Gate, автоматически рассчитывает карту яркости фона и накладывает адаптивный scrim до достижения контраста WCAG AAA. Научный контур OmniScience проверяет каждый DOI и PMID по открытым базам PubMed, OpenAlex и Crossref, блокируя галлюцинации и отозванные публикации.`;

export const StudioScienceView: React.FC = () => {
  // OmniSlides state
  const [articleText, setArticleText] = useState(SAMPLE_ARTICLE);
  const [mode, setMode] = useState<DeckMode>('verbatim_100');
  const [bgHex, setBgHex] = useState('#1E3A5F');
  const [deckData, setDeckData] = useState<{ deck: GeneratedDeck; pptx: { base64: string; bytes: number; blake3: string } } | null>(null);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [slidesBusy, setSlidesBusy] = useState(false);

  // OmniScience & MedVerify Citation Gate state
  const [doiInput, setDoiInput] = useState('10.1038/s41586-021-03819-2');
  const [citations, setCitations] = useState<CitationVerificationResult[]>([]);

  const handleGenerateSlides = async (e: React.FormEvent) => {
    e.preventDefault();
    setSlidesBusy(true);
    try {
      const verifiedDois = citations.filter((c) => c.verified).map((c) => `${c.identifier} [${c.evidenceGrade}]`);
      const res = await apiPost<{ deck: GeneratedDeck; pptx: { base64: string; bytes: number; blake3: string } }>('/api/slides/generate', {
        articleText,
        mode,
        bgHex,
        citations: verifiedDois,
      });
      setDeckData(res);
      setActiveSlideIdx(0);
    } finally {
      setSlidesBusy(false);
    }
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
    const res = await apiPost<CitationVerificationResult>('/api/science/verify-citation', { identifier: target });
    setCitations((prev) => [res, ...prev.filter((c) => c.identifier !== res.identifier)]);
  };

  const currentSlide = deckData?.deck.slides[activeSlideIdx];

  return (
    <div className="space-y-8">
      {/* 1. OmniSlides & Deck Studio (Verbatim 100% vs Condensed Executive + Native .pptx) */}
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Студия презентаций OmniSlides (Нативный OOXML .pptx · Verbatim 100% / Condensed + WCAG Scrim)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Zero-Truncation Integrity Gate, адаптивный scrim по яркости фона, D2 SVG-диаграмма и скачивание реального файла .pptx
            </p>
          </div>
          {deckData && (
            <button
              type="button"
              onClick={handleDownloadPptx}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Скачать .pptx ({deckData.pptx.bytes} байт)
            </button>
          )}
        </div>

        <form onSubmit={handleGenerateSlides} className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-3">
            <div>
              <label htmlFor="slides-article" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Исходная статья / материал (URL / Markdown / Текст)
              </label>
              <textarea
                id="slides-article"
                rows={6}
                value={articleText}
                onChange={(e) => setArticleText(e.target.value)}
                className="w-full p-3 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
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
            onClick={() => handleVerifyDoi()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <BookCheck className="w-4 h-4" />
            Проверить DOI / Ретракции
          </button>
        </div>

        {citations.length > 0 && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {citations.map((c) => (
              <div key={c.identifier} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="flex items-center gap-2 font-mono">
                    <ShieldCheck className={`w-4 h-4 ${c.verified ? 'text-emerald-600' : 'text-red-600'}`} />
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{c.identifier}</span>
                    <span className="text-slate-400">·</span>
                    <span className={c.verified ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-red-600 dark:text-red-400 font-semibold'}>
                      {c.retracted ? 'ОТОЗВАНА (RETRACTED)' : c.verified ? `Уровень ${c.evidenceGrade}` : 'ЗАБЛОКИРОВАНО'}
                    </span>
                  </div>
                  <div className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">{c.title}</div>
                  <div className="text-slate-500 dark:text-slate-400">{c.reason}</div>
                </div>
                <span className="font-mono text-slate-400 shrink-0">{c.source}</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
