import React, { useEffect, useRef, useState } from 'react';
import { BookCheck, Box, Check, Copy, Download, Dumbbell, ExternalLink, Film, Plus, Presentation, RotateCcw, Save, ShieldCheck, Trash2 } from 'lucide-react';
import { apiDelete, apiGet, apiPost } from '../api/client';
import { ExplainDisclosure } from './ExplainDisclosure';
import { AllSportsStudioView } from './AllSportsStudioView';
import type { CitationVerificationResult, DeckMode, GeneratedDeck } from '../engine/distill_slides_science';
import type { FfmpegDryRunPlan, Mesh3dQaReport, MultiFormatPublication } from '../engine/research_qa_media';

interface Props {
  onLinkToResearch?: (topic: string) => void;
  onDispatchWorkerTask?: (title: string, prompt: string) => void;
  onPlanInOrchestrator?: (prompt: string) => void;
}

const SAMPLE_ARTICLE = `Автономная инженерная ОС OmniAgents v8.1 объединяет Pure Rust ядро Контура 1 и изолированный Контур 2 на базе uv с жёстким потолком VRAM 5.2 ГБ для NVIDIA RTX 3060. Система дистилляции OmniDistill сохраняет верифицированные решения и пары исправлений ORPO в модель-независимом формате .omnidistill.zst, позволяя в один клик переобучать любую новую локальную модель при её замене. Модуль OmniSlides гарантирует стопроцентную дословную передачу текста статьи в нативный OOXML .pptx без обрезаний через Zero-Truncation Integrity Gate, автоматически рассчитывает карту яркости фона и накладывает адаптивный scrim до достижения контраста WCAG AAA. Научный контур OmniScience проверяет каждый DOI и PMID по открытым базам PubMed, OpenAlex и Crossref, блокируя галлюцинации и отозванные публикации.`;

export const StudioScienceView: React.FC<Props> = ({ onLinkToResearch, onDispatchWorkerTask, onPlanInOrchestrator }) => {
  type StudioTab = 'allsports_3d' | 'omni_slides' | 'media_3d_video' | 'omni_science';
  const [activeStudioTab, setActiveStudioTab] = useState<StudioTab>('allsports_3d');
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
  const [slidesNotice, setSlidesNotice] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editBgHex, setEditBgHex] = useState('#1E3A5F');
  const [savingSlide, setSavingSlide] = useState(false);
  const [liveTypstPdf, setLiveTypstPdf] = useState<{ ok: boolean; pdfBytes: number; pdfSha256: string; pdfBase64?: string; elapsedMs: number; error?: string } | null>(null);
  const [liveD2Svg, setLiveD2Svg] = useState<{ ok: boolean; svg: string; svgBytes: number; elapsedMs: number } | null>(null);

  // OmniScience & MedVerify Citation Gate state (live Crossref/PubMed/OpenAlex + localStorage library)
  type SavedCitation = CitationVerificationResult & {
    liveNetworkUsed?: boolean;
    httpStatus?: number;
    journalOrVenue?: string;
    year?: number;
    citationCount?: number;
    url?: string;
  };
  const [doiInput, setDoiInput] = useState('10.1038/s41586-021-03819-2');
  const [batchDois, setBatchDois] = useState('10.1038/s41586-021-03819-2\n10.1016/S0140-6736(97)11096-0');
  const [doiBusy, setDoiBusy] = useState(false);
  const [doiError, setDoiError] = useState<string | null>(null);
  const [citationFilter, setCitationFilter] = useState<'all' | 'verified' | 'blocked'>('all');
  const [citationSearch, setCitationSearch] = useState('');
  const [citations, setCitations] = useState<SavedCitation[]>(() => {
    try {
      const raw = localStorage.getItem('omni_verified_citations_v1');
      if (raw) return JSON.parse(raw) as SavedCitation[];
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem('omni_verified_citations_v1', JSON.stringify(citations.slice(0, 50)));
    } catch {
      // ignore
    }
  }, [citations]);

  useEffect(() => {
    let cancelled = false;
    apiGet<{ ok?: boolean; citations?: SavedCitation[] }>('/api/science/citations')
      .then((res) => {
        if (cancelled || !Array.isArray(res?.citations) || res.citations.length === 0) return;
        setCitations((prev) => {
          const seen = new Set(res.citations!.map((c) => c.identifier.trim().toLowerCase()));
          const merged = [...res.citations!, ...prev.filter((p) => !seen.has(p.identifier.trim().toLowerCase()))];
          return merged.slice(0, 50);
        });
      })
      .catch(() => {
        // ignore if offline
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (deckData) return;
    apiGet<{
      deck: GeneratedDeck;
      pptx?: { base64: string; bytes: number; blake3: string };
      multiFormat?: MultiFormatPublication;
      sourceTitle?: string;
      updatedAt?: string;
    }>('/api/slides/active')
      .then((res) => {
        if (cancelled || !res?.deck) return;
        setDeckData({
          deck: res.deck,
          pptx: res.pptx ?? { base64: '', bytes: 0, blake3: 'disk-active' },
          multiFormat: res.multiFormat,
          sourceTitle: res.sourceTitle,
        });
        setActiveSlideIdx(0);
      })
      .catch(() => {
        // ignore if unavailable
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const sl = deckData?.deck.slides[activeSlideIdx];
    if (!sl) return;
    setEditTitle(sl.title);
    setEditBody(sl.bodyText);
    setEditNotes(sl.speakerNotes);
    setEditBgHex(sl.backgroundHex || '#1E3A5F');
  }, [deckData, activeSlideIdx]);

  // Stage A7: 3D GLB binary parser/generator + 6-View wireframe & real local FFmpeg PNG renderer
  type PresetMeshKind = 'omni_drone' | 'icosa_core' | 'servo_arm' | 'terrain_grid';
  const [assetName, setAssetName] = useState('omni_drone.glb');
  const [meshPreset, setMeshPreset] = useState<PresetMeshKind>('omni_drone');
  const [uploadedGlbB64, setUploadedGlbB64] = useState<string | null>(null);
  const [wireframeMode, setWireframeMode] = useState(false);
  const [meshReport, setMeshReport] = useState<(Mesh3dQaReport & {
    realGlb?: {
      assetName: string;
      format: string;
      rawBytes: number;
      quantizedEstimatedBytes: number;
      reductionPct: number;
      meshCount: number;
      vertexCount: number;
      triangleCount: number;
      boundsMin: [number, number, number];
      boundsMax: [number, number, number];
      blake3: string;
      glbBase64: string;
      projectionEdges: Array<[number, number]>;
      vertices3d: Array<[number, number, number]>;
    };
  }) | null>(null);
  const [videoFile, setVideoFile] = useState('scrcpy_android_crash.mp4');
  const [videoCodec, setVideoCodec] = useState<'h264_nvenc' | 'hevc_nvenc'>('h264_nvenc');
  const [videoResolution, setVideoResolution] = useState<'1280x720' | '1920x1080' | '3840x2160'>('1920x1080');
  const [videoCrf, setVideoCrf] = useState(21);
  const [ebuR128, setEbuR128] = useState(true);
  const [sheetGrid, setSheetGrid] = useState<'2x2' | '4x2'>('4x2');
  const [ffmpegCopied, setFfmpegCopied] = useState(false);
  const [yawDeg, setYawDeg] = useState(0);
  const [pitchDeg, setPitchDeg] = useState(0);
  const mediaAutoLoadedRef = useRef(false);
  const [ffmpegPlan, setFfmpegPlan] = useState<(Omit<FfmpegDryRunPlan, 'contactSheetFrames'> & {
    hostAvailable?: boolean;
    ffmpegVersion?: string;
    detectedEncoders?: string[];
    hwAccelNote?: string;
    requestedCodec?: string;
    renderedClipBytes?: number;
    ffprobeSummary?: string;
    contactSheetFrames: Array<{ timecode: string; scene: string; pngDataUrl?: string; bytes?: number }>;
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

  const handleSaveLiveSlide = async () => {
    if (!deckData) return;
    const sl = deckData.deck.slides[activeSlideIdx];
    if (!sl) return;
    setSavingSlide(true);
    setSlidesNotice(null);
    setSlidesError(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        deck: GeneratedDeck;
        pptx?: { base64: string; bytes: number; blake3: string };
        multiFormat?: MultiFormatPublication;
        updatedAt: string;
      }>('/api/slides/live-edit', {
        slideIndex: sl.index,
        title: editTitle,
        bodyText: editBody,
        speakerNotes: editNotes,
        backgroundHex: editBgHex,
      });
      setDeckData((prev) =>
        prev
          ? {
              ...prev,
              deck: res.deck,
              pptx: res.pptx ?? prev.pptx,
              multiFormat: res.multiFormat ?? prev.multiFormat,
            }
          : prev,
      );
      setSlidesNotice(`Слайд #${sl.index} сохранён на диск (.omni/active-deck.json), .pptx/${res.pptx?.bytes ?? 0} Б и Typst пересобраны.`);
    } catch (err) {
      setSlidesError((err as Error).message);
    } finally {
      setSavingSlide(false);
    }
  };

  const handleSlideSorterAction = async (action: 'add' | 'delete', targetIndex: number) => {
    if (!deckData) return;
    setSavingSlide(true);
    setSlidesNotice(null);
    setSlidesError(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        deck: GeneratedDeck;
        pptx?: { base64: string; bytes: number; blake3: string };
        multiFormat?: MultiFormatPublication;
        editedSlide?: { index: number };
      }>('/api/slides/live-edit', {
        action,
        slideIndex: targetIndex,
        backgroundHex: editBgHex,
      });
      setDeckData((prev) =>
        prev
          ? {
              ...prev,
              deck: res.deck,
              pptx: res.pptx ?? prev.pptx,
              multiFormat: res.multiFormat ?? prev.multiFormat,
            }
          : prev,
      );
      if (res.editedSlide?.index) {
        setActiveSlideIdx(Math.max(0, Math.min(res.deck.slides.length - 1, res.editedSlide.index - 1)));
      }
      setSlidesNotice(action === 'add' ? 'Новый слайд добавлен в .omni/active-deck.json и .pptx пересобран.' : 'Слайд удалён, нумерация и .pptx обновлены.');
    } catch (err) {
      setSlidesError((err as Error).message);
    } finally {
      setSavingSlide(false);
    }
  };

  const handleBatchVerify = async () => {
    const ids = batchDois
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
    if (ids.length === 0) return;
    setDoiBusy(true);
    setDoiError(null);
    try {
      for (const id of ids) {
        const res = await apiPost<SavedCitation>('/api/science/verify-citation', { identifier: id });
        setCitations((prev) => [res, ...prev.filter((c) => c.identifier !== res.identifier)]);
      }
    } catch (err) {
      setDoiError((err as Error).message);
    } finally {
      setDoiBusy(false);
    }
  };

  const handleExportBibtex = () => {
    const verified = citations.filter((c) => c.verified);
    if (verified.length === 0) return;
    const bib = verified
      .map((c, idx) => {
        const key = c.identifier.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 24) || `ref_${idx + 1}`;
        return `@article{${key},\n  title = {${c.title}},\n  journal = {${c.journalOrVenue || c.source}},\n  year = {${c.year || '2026'}},\n  doi = {${c.identifier}},\n  note = {Evidence Grade: ${c.evidenceGrade}}\n}`;
      })
      .join('\n\n');
    triggerTextDownload(bib, 'omni-citations.bib', 'application/x-bibtex;charset=utf-8');
  };

  const handleExportMdRefs = () => {
    if (citations.length === 0) return;
    const md = citations
      .map((c) => `- [${c.retracted ? 'RETRACTED' : c.verified ? c.evidenceGrade : 'BLOCKED'}] **${c.title}** — \`${c.identifier}\` (${c.journalOrVenue || c.source}, ${c.year || 'n/d'})`)
      .join('\n');
    triggerTextDownload(`# Проверенная библиография OmniScience\n\n${md}\n`, 'omni-citations.md', 'text/markdown;charset=utf-8');
  };

  const handleVerifyDoi = async (identifierToCheck?: string) => {
    const target = identifierToCheck ?? doiInput;
    setDoiBusy(true);
    setDoiError(null);
    try {
      const res = await apiPost<SavedCitation>('/api/science/verify-citation', { identifier: target });
      setCitations((prev) => [res, ...prev.filter((c) => c.identifier !== res.identifier)]);
    } catch (err) {
      setDoiError((err as Error).message);
    } finally {
      setDoiBusy(false);
    }
  };

  const handleCompileDeckTypstPdf = async () => {
    if (!deckData) return;
    const body = deckData.deck.slides
      .map((s, idx) => `${idx > 0 ? '#pagebreak()\n' : ''}= ${s.title}\n_${s.partLabel || 'Slide ' + s.index}_\n\n${s.bodyText}\n\n#text(size: 9pt, fill: gray)[${s.citations.join(' · ') || 'OmniSlides WCAG ' + s.wcagGrade}]`)
      .join('\n\n');
    const res = await apiPost<{ ok: boolean; pdfBytes: number; pdfSha256: string; pdfBase64?: string; elapsedMs: number; error?: string }>('/api/tools/typst', {
      source: `#set page(paper: "presentation-16-9", margin: 1.4cm)\n#set text(size: 13pt)\n${body}`,
    });
    setLiveTypstPdf(res);
  };

  const handleRenderLiveD2 = async () => {
    if (!deckData) return;
    const d2Src = [
      'direction: right',
      `Ingest -> Mode: "${deckData.deck.mode}"`,
      ...deckData.deck.slides.slice(0, 3).map((s, i) => `Mode -> Slide${i + 1}: "WCAG ${s.wcagGrade}"`),
      'Slide1 -> PPTX: "OOXML"',
    ].join('\n');
    const res = await apiPost<{ ok: boolean; svg: string; svgBytes: number; elapsedMs: number }>('/api/tools/d2', { source: d2Src });
    setLiveD2Svg(res);
  };

  const handleGlbUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAssetName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const idx = reader.result.indexOf('base64,');
        setUploadedGlbB64(idx >= 0 ? reader.result.slice(idx + 7) : reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleAnalyze3d = async (overridePreset?: PresetMeshKind) => {
    const p = overridePreset ?? meshPreset;
    const res = await apiPost<NonNullable<typeof meshReport>>('/api/media/3d-analyze', {
      assetName: uploadedGlbB64 ? assetName : `${p}.glb`,
      preset: p,
      glbBase64: uploadedGlbB64 ?? undefined,
      triangles: 42800,
    });
    setMeshReport(res);
  };

  const handleDownloadGlb = () => {
    const b64 = meshReport?.realGlb?.glbBase64;
    if (!b64) return;
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: 'model/gltf-binary' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = meshReport?.realGlb?.assetName || 'omni_mesh.glb';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFfmpegDryRun = async () => {
    const res = await apiPost<NonNullable<typeof ffmpegPlan>>('/api/media/ffmpeg-dryrun', {
      inputFile: videoFile,
      codec: videoCodec,
      resolution: videoResolution,
      crf: videoCrf,
      ebuR128,
      sheetGrid,
    });
    setFfmpegPlan(res);
  };

  const handleDownloadFfmpegScript = () => {
    if (!ffmpegPlan) return;
    const script = `#!/usr/bin/env bash\nset -euo pipefail\nmkdir -p out\n${ffmpegPlan.dryRunCommand}\n`;
    const blob = new Blob([script], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omni-ffmpeg-${videoFile.replace(/[^a-zA-Z0-9_-]/g, '_')}.sh`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (activeStudioTab !== 'media_3d_video' || mediaAutoLoadedRef.current) return;
    mediaAutoLoadedRef.current = true;
    void handleAnalyze3d('omni_drone');
    void handleFfmpegDryRun();
  }, [activeStudioTab]);

  const currentSlide = deckData?.deck.slides[activeSlideIdx];

  const filteredCitations = citations.filter((c) => {
    if (citationFilter === 'verified' && (!c.verified || c.retracted)) return false;
    if (citationFilter === 'blocked' && c.verified && !c.retracted) return false;
    const q = citationSearch.trim().toLowerCase();
    if (!q) return true;
    return `${c.identifier} ${c.title} ${c.journalOrVenue ?? ''} ${c.source}`.toLowerCase().includes(q);
  });

  const verifiedCitationsCount = citations.filter((c) => c.verified && !c.retracted).length;
  const blockedCitationsCount = citations.length - verifiedCitationsCount;

  return (
    <div className="space-y-4">
      {/* Studio Category Sub-tabs + Inline Telemetry */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-2 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-xs font-medium">
        <div
          role="tablist"
          aria-label="Разделы студии и науки"
          className="flex flex-wrap items-center gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeStudioTab === 'allsports_3d'}
            onClick={() => setActiveStudioTab('allsports_3d')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
              activeStudioTab === 'allsports_3d'
                ? 'bg-emerald-600 text-white font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Dumbbell className="w-3.5 h-3.5 shrink-0" />
            <span>AllSports 3D</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeStudioTab === 'omni_slides'}
            onClick={() => setActiveStudioTab('omni_slides')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
              activeStudioTab === 'omni_slides'
                ? 'bg-blue-600 text-white font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Presentation className="w-3.5 h-3.5 shrink-0" />
            <span>OmniSlides (.pptx · Typst)</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeStudioTab === 'media_3d_video'}
            onClick={() => setActiveStudioTab('media_3d_video')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
              activeStudioTab === 'media_3d_video'
                ? 'bg-indigo-600 text-white font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Film className="w-3.5 h-3.5 shrink-0" />
            <span>3D GLB и FFmpeg Видео</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeStudioTab === 'omni_science'}
            onClick={() => setActiveStudioTab('omni_science')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
              activeStudioTab === 'omni_science'
                ? 'bg-purple-600 text-white font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <BookCheck className="w-3.5 h-3.5 shrink-0" />
            <span>OmniScience и MedVerify</span>
          </button>
        </div>

        <div className="hidden xl:flex items-center gap-2.5 px-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          <span>Слайдов: <strong className="text-slate-900 dark:text-slate-100">{deckData?.deck.slides.length ?? 0}</strong></span>
          <span aria-hidden="true">·</span>
          <span>DOI ок: <strong className="text-emerald-600 dark:text-emerald-400">{verifiedCitationsCount}</strong> / блок <strong className="text-amber-600 dark:text-amber-400">{blockedCitationsCount}</strong></span>
          {meshReport?.realGlb && (
            <>
              <span aria-hidden="true">·</span>
              <span>GLB: <strong className="text-indigo-600 dark:text-indigo-400">{meshReport.realGlb.triangleCount} Δ</strong></span>
            </>
          )}
        </div>
      </div>

      {activeStudioTab === 'allsports_3d' && (
        <AllSportsStudioView
          onLinkToResearch={onLinkToResearch}
          onDispatchWorkerTask={onDispatchWorkerTask}
          onPlanInOrchestrator={onPlanInOrchestrator}
        />
      )}

      {/* 1. OmniSlides & Deck Studio (Verbatim 100% vs Condensed Executive + Native .pptx + Multi-Format Publishing) */}
      {activeStudioTab === 'omni_slides' && (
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
              {deckData.pptx.base64 && (
              <button
                type="button"
                onClick={handleDownloadPptx}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-700 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                .pptx ({deckData.pptx.bytes} Б)
              </button>
              )}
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
                  <button
                    type="button"
                    onClick={handleCompileDeckTypstPdf}
                    className="px-2.5 py-2 text-xs font-mono rounded-md border border-emerald-400 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950 whitespace-nowrap"
                  >
                    PDF (Typst)
                  </button>
                  <button
                    type="button"
                    onClick={handleRenderLiveD2}
                    className="px-2.5 py-2 text-xs font-mono rounded-md border border-blue-400 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950 whitespace-nowrap"
                  >
                    D2 SVG
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <ExplainDisclosure
          compact
          title="Зачем OmniSlides Verbatim 100%, WCAG Scrim и OOXML .pptx?"
          what="Собирает презентацию в нативном OOXML .pptx, Typst .typ, HTML5 Reveal и Audio Briefing, проверяет сохранность 100% слов (Zero-Truncation Gate) и автоматически подбирает затемняющий scrim под контраст WCAG AAA."
          why="Текст статьи или документации переносится на слайды без выдумок и обрезания, а надписи остаются читаемыми на любом фоне."
        />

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

                {/* Interactive Slide Filmstrip Sorter */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {deckData.deck.slides.map((s, idx) => (
                      <button
                        key={s.index}
                        type="button"
                        onClick={() => setActiveSlideIdx(idx)}
                        title={s.title}
                        className={`inline-flex items-center gap-1.5 max-w-[170px] px-2.5 py-1 text-xs rounded-md border transition-colors ${
                          idx === activeSlideIdx
                            ? 'bg-blue-600 text-white border-blue-600 font-medium'
                            : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="font-mono font-bold shrink-0">#{s.index}</span>
                        <span className="truncate">{s.title}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={savingSlide}
                      onClick={() => void handleSlideSorterAction('add', currentSlide.index)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md border border-emerald-500/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-50"
                      title="Добавить слайд после текущего"
                    >
                      <Plus className="w-3 h-3" />
                      Слайд
                    </button>
                    {deckData.deck.slides.length > 1 && (
                      <button
                        type="button"
                        disabled={savingSlide}
                        onClick={() => void handleSlideSorterAction('delete', currentSlide.index)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-md border border-red-400/50 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
                        title="Удалить текущий слайд"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">
                    Живой редактор · .omni/active-deck.json
                  </span>
                </div>

                {/* Live Disk-Backed Slide Editor (synced with Mobile Remote) */}
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      Редактировать слайд #{currentSlide.index} на диске
                    </span>
                    <div className="flex items-center gap-1.5">
                      {['#1E3A5F', '#0F172A', '#14532D', '#4C1D95', '#7C2D12'].map((swatch) => (
                        <button
                          key={swatch}
                          type="button"
                          aria-label={`Цвет темы ${swatch}`}
                          onClick={() => setEditBgHex(swatch)}
                          className={`w-5 h-5 rounded border ${editBgHex.toUpperCase() === swatch ? 'ring-2 ring-blue-500 border-white' : 'border-slate-500/60'}`}
                          style={{ backgroundColor: swatch }}
                        />
                      ))}
                      <input
                        aria-label="Цвет фона текущего слайда"
                        type="color"
                        value={editBgHex}
                        onChange={(e) => setEditBgHex(e.target.value)}
                        className="h-7 w-9 rounded border border-slate-300 dark:border-slate-700 bg-transparent cursor-pointer"
                      />
                      <button
                        type="button"
                        disabled={savingSlide}
                        onClick={() => void handleSaveLiveSlide()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-medium disabled:opacity-50"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {savingSlide ? 'Сохраняю…' : 'Сохранить слайд'}
                      </button>
                    </div>
                  </div>
                  <input
                    aria-label="Заголовок текущего слайда"
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 font-medium"
                  />
                  <textarea
                    aria-label="Текст текущего слайда"
                    rows={3}
                    value={editBody}
                    onChange={(e) => setEditBody(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                  <input
                    aria-label="Заметки докладчика"
                    type="text"
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Заметки докладчика (видны на смартфоне)..."
                    className="w-full px-2.5 py-1.5 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-mono text-[11px]"
                  />
                  {slidesNotice && (
                    <div className="text-emerald-600 dark:text-emerald-400 font-medium">{slidesNotice}</div>
                  )}
                </div>

                {liveTypstPdf && (
                  <div className="p-2.5 rounded bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                    <span>
                      {liveTypstPdf.ok
                        ? `Typst PDF скомпилирован: ${liveTypstPdf.pdfBytes} Б · sha256=${liveTypstPdf.pdfSha256.slice(0, 10)} (${liveTypstPdf.elapsedMs} мс)`
                        : `Ошибка Typst: ${liveTypstPdf.error}`}
                    </span>
                    {liveTypstPdf.ok && liveTypstPdf.pdfBase64 && (
                      <button
                        type="button"
                        onClick={() => {
                          const bytes = Uint8Array.from(atob(liveTypstPdf.pdfBase64!), (c) => c.charCodeAt(0));
                          const blob = new Blob([bytes], { type: 'application/pdf' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `OmniSlides-${deckData.deck.mode}.pdf`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="px-2.5 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        Скачать PDF
                      </button>
                    )}
                  </div>
                )}

                {/* Live D2 Architecture Diagram SVG */}
                <div className="pt-2">
                  <div className="text-xs text-slate-500 mb-1.5">
                    Векторная схема конвейера ({liveD2Svg?.ok ? `live d2 SVG · ${liveD2Svg.svgBytes} Б` : 'omni-diagram-mcp / D2 SVG'})
                  </div>
                  <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#0B0F17] p-2">
                    {liveD2Svg?.ok && liveD2Svg.svg ? (
                      <img
                        src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(liveD2Svg.svg)}`}
                        alt="Живая D2 диаграмма презентации"
                        className="w-full max-h-40 object-contain bg-white rounded p-1"
                      />
                    ) : (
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
                    )}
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
      )}

      {/* 2. OmniScience & MedVerify: Evidence Grading 1A-4 & Citation/Retraction Gate */}
      {activeStudioTab === 'omni_science' && (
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

        <ExplainDisclosure
          compact
          title="Как работает OmniScience MedVerify Citation Gate?"
          what="Проверяет каждый DOI/PMID через живые открытые базы Crossref / OpenAlex / PubMed, присваивает уровень доказательности 1A–4 и блокирует отозванные (retracted) или вымышленные ссылки."
          why="Не позволяет агенту вставлять в научные отчёты и презентации сгенерированные галлюцинации или опровергнутые исследования."
        />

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

        {/* Batch Verifier & Export Toolbar */}
        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              Пакетная проверка DOI / Библиотека цитат ({citations.length})
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={doiBusy}
                onClick={() => void handleBatchVerify()}
                className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-medium disabled:opacity-50"
              >
                Проверить список
              </button>
              <button
                type="button"
                disabled={!citations.some((c) => c.verified)}
                onClick={handleExportBibtex}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                Экспорт .bib
              </button>
              <button
                type="button"
                disabled={citations.length === 0}
                onClick={handleExportMdRefs}
                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
              >
                Экспорт .md
              </button>
              <button
                type="button"
                disabled={!citations.some((c) => c.verified)}
                onClick={() => setActiveStudioTab('omni_slides')}
                className="px-2.5 py-1 rounded border border-emerald-500/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-40"
              >
                В OmniSlides →
              </button>
              {citations.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCitations([]);
                    void apiDelete('/api/science/citations').catch(() => {});
                  }}
                  aria-label="Очистить библиотеку цитат"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400"
                  title="Очистить библиотеку"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          <textarea
            aria-label="Список DOI для пакетной проверки"
            rows={2}
            value={batchDois}
            onChange={(e) => setBatchDois(e.target.value)}
            placeholder="По одному DOI/PMID на строку..."
            className="w-full px-2.5 py-1.5 font-mono text-[11px] rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          />
        </div>

        {doiError && (
          <div role="alert" className="p-3 rounded bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
            {doiError}
          </div>
        )}

        {citations.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 overflow-hidden text-xs">
                {(
                  [
                    { id: 'all' as const, label: `Все (${citations.length})` },
                    { id: 'verified' as const, label: `Подтверждены (${verifiedCitationsCount})` },
                    { id: 'blocked' as const, label: `Заблокированы (${blockedCitationsCount})` },
                  ]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setCitationFilter(f.id)}
                    className={`px-2.5 py-1 font-medium whitespace-nowrap ${
                      citationFilter === f.id
                        ? 'bg-purple-600 text-white'
                        : 'bg-white dark:bg-[#0B0F17] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                aria-label="Фильтр библиотеки цитат"
                value={citationSearch}
                onChange={(e) => setCitationSearch(e.target.value)}
                placeholder="Поиск по DOI, названию, журналу..."
                className="w-full sm:w-64 px-2.5 py-1 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredCitations.map((c) => (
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
                  <div className="flex items-center gap-2 shrink-0">
                    {c.verified && onLinkToResearch && (
                      <button
                        type="button"
                        onClick={() => onLinkToResearch(`${c.title} (${c.identifier})`)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-purple-500/40 text-purple-700 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-950/30 font-medium whitespace-nowrap"
                      >
                        <ExternalLink className="w-3 h-3" />
                        В OpenResearch →
                      </button>
                    )}
                    <span className="font-mono text-slate-400">{c.source}</span>
                  </div>
                </div>
              ))}
              {filteredCitations.length === 0 && (
                <div className="py-6 text-center text-xs text-slate-500">
                  Нет публикаций под выбранный фильтр.
                </div>
              )}
            </div>
          </div>
        )}
      </section>
      )}

      {/* 3. Stage A7: OmniMedia 3D (GLB meshopt + Blender 6-View QA) & FFmpeg NVENC RTX 3060 dryRun */}
      {activeStudioTab === 'media_3d_video' && (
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

          <ExplainDisclosure
            compact
            title="Зачем 3D CAD/GLB Studio и Blender 6-View QA?"
            what="Оценивает квантование meshopt, количество треугольников и пиковую VRAM (<=5.2 ГБ) с рендером 6 контрольных ракурсов."
            why="Предотвращает падения рендеринга 3D-ассетов на мобильном клиенте и локальной видеокарте RTX 3060."
          />

          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Пресет процедурного .glb меша"
              value={meshPreset}
              onChange={(e) => {
                const next = e.target.value as PresetMeshKind;
                setMeshPreset(next);
                setUploadedGlbB64(null);
                setAssetName(`${next}.glb`);
              }}
              className="px-2.5 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              <option value="omni_drone">omni_drone.glb</option>
              <option value="icosa_core">icosa_core.glb</option>
              <option value="servo_arm">servo_arm.glb</option>
              <option value="terrain_grid">terrain_grid.glb</option>
            </select>
            <label className="px-2.5 py-2 text-xs rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap">
              Загрузить .glb
              <input type="file" accept=".glb" onChange={handleGlbUpload} className="sr-only" />
            </label>
            <button
              type="button"
              onClick={() => handleAnalyze3d()}
              className="px-3.5 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              Разбор GLB + 6 ракурсов
            </button>
            {meshReport?.realGlb && (
              <button
                type="button"
                onClick={handleDownloadGlb}
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium rounded-md border border-emerald-500 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950 whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                .glb ({meshReport.realGlb.rawBytes} Б)
              </button>
            )}
          </div>

          {/* Interactive 6-View Orthographic Projections computed from Real GLB Vertices */}
          {meshReport?.realGlb ? (
            <div className="space-y-3">
              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-3 text-[11px]">
                <label className="flex items-center gap-2 flex-1 min-w-[140px]">
                  <span className="font-mono text-slate-500">Yaw {yawDeg}°</span>
                  <input
                    aria-label="Поворот 3D модели по оси Yaw"
                    type="range"
                    min={-180}
                    max={180}
                    step={5}
                    value={yawDeg}
                    onChange={(e) => setYawDeg(Number(e.target.value))}
                    className="flex-1 accent-blue-600"
                  />
                </label>
                <label className="flex items-center gap-2 flex-1 min-w-[140px]">
                  <span className="font-mono text-slate-500">Pitch {pitchDeg}°</span>
                  <input
                    aria-label="Наклон 3D модели по оси Pitch"
                    type="range"
                    min={-90}
                    max={90}
                    step={5}
                    value={pitchDeg}
                    onChange={(e) => setPitchDeg(Number(e.target.value))}
                    className="flex-1 accent-blue-600"
                  />
                </label>
                {(yawDeg !== 0 || pitchDeg !== 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      setYawDeg(0);
                      setPitchDeg(0);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Сброс
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { label: 'Front (XY)', proj: (v: [number, number, number]) => [v[0], -v[1]] },
                    { label: 'Top (XZ)', proj: (v: [number, number, number]) => [v[0], v[2]] },
                    { label: 'Side (ZY)', proj: (v: [number, number, number]) => [v[2], -v[1]] },
                    { label: 'Back (-XY)', proj: (v: [number, number, number]) => [-v[0], -v[1]] },
                    { label: 'Bottom (X-Z)', proj: (v: [number, number, number]) => [v[0], -v[2]] },
                    { label: 'Iso 3/4', proj: (v: [number, number, number]) => [(v[0] - v[2]) * 0.72, -v[1] * 0.8 + (v[0] + v[2]) * 0.35] },
                  ] as const
                ).map((cam) => {
                  const yawRad = (yawDeg * Math.PI) / 180;
                  const pitchRad = (pitchDeg * Math.PI) / 180;
                  const cosY = Math.cos(yawRad);
                  const sinY = Math.sin(yawRad);
                  const cosP = Math.cos(pitchRad);
                  const sinP = Math.sin(pitchRad);
                  const verts = meshReport.realGlb!.vertices3d.map(([x, y, z]): [number, number, number] => {
                    const x1 = x * cosY - z * sinY;
                    const z1 = x * sinY + z * cosY;
                    const y2 = y * cosP - z1 * sinP;
                    const z2 = y * sinP + z1 * cosP;
                    return [x1, y2, z2];
                  });
                  const edges = meshReport.realGlb!.projectionEdges;
                  const pts = verts.map((v) => cam.proj(v));
                  const xs = pts.map((p) => p[0]);
                  const ys = pts.map((p) => p[1]);
                  const span = Math.max(0.2, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
                  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
                  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
                  const mapPt = (idx: number) => {
                    const p = pts[idx] ?? [0, 0];
                    return [50 + ((p[0] - cx) / span) * 76, 36 + ((p[1] - cy) / span) * 52];
                  };
                  return (
                    <div key={cam.label} className="p-1.5 rounded bg-[#0B0F17] border border-slate-800">
                      <div className="text-[10px] font-mono text-slate-400 mb-1">{cam.label}</div>
                      <svg viewBox="0 0 100 72" className="w-full h-16" role="img" aria-label={cam.label}>
                        {edges.map(([a, b], i) => {
                          const [x1, y1] = mapPt(a);
                          const [x2, y2] = mapPt(b);
                          return (
                            <line
                              key={i}
                              x1={x1}
                              y1={y1}
                              x2={x2}
                              y2={y2}
                              stroke={wireframeMode ? '#38BDF8' : '#60A5FA'}
                              strokeWidth="1.2"
                              strokeDasharray={wireframeMode ? '2 1.5' : undefined}
                            />
                          );
                        })}
                      </svg>
                    </div>
                  );
                })}
              </div>
              <div className="p-3 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs font-mono space-y-1">
                <div className="text-emerald-600 dark:text-emerald-400 font-semibold">
                  {meshReport.realGlb.format} · Вершин: {meshReport.realGlb.vertexCount} · Треугольников: {meshReport.realGlb.triangleCount} · meshopt -{meshReport.realGlb.reductionPct}%
                </div>
                <div className="text-slate-600 dark:text-slate-400">
                  Байты: {meshReport.realGlb.rawBytes} → ~{meshReport.realGlb.quantizedEstimatedBytes} Б · Bounds: [{meshReport.realGlb.boundsMin.join(', ')}] .. [{meshReport.realGlb.boundsMax.join(', ')}]
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'omni_drone' as const, name: 'omni_drone.glb', desc: 'Квадрокоптер · 4 луча · рама' },
                    { id: 'icosa_core' as const, name: 'icosa_core.glb', desc: 'Икосаэдрическое ядро · симметрия' },
                    { id: 'servo_arm' as const, name: 'servo_arm.glb', desc: 'Сервопривод · 2 плеча · шарнир' },
                    { id: 'terrain_grid' as const, name: 'terrain_grid.glb', desc: 'Сетка рельефа · топология' },
                  ]
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setMeshPreset(preset.id);
                      setUploadedGlbB64(null);
                      setAssetName(preset.name);
                      void handleAnalyze3d(preset.id);
                    }}
                    className={`text-left p-3 rounded-lg border transition-colors ${
                      meshPreset === preset.id
                        ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] hover:border-blue-400'
                    }`}
                  >
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">{preset.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{preset.desc}</div>
                  </button>
                ))}
              </div>
              <div className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-500 flex flex-wrap items-center justify-between gap-2">
                <span>6 проекций: Front · Top · Side · Back · Bottom · Iso</span>
                <span className="text-blue-600 dark:text-blue-400">glTF 2.0 + meshopt</span>
              </div>
            </div>
          )}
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

          <ExplainDisclosure
            compact
            title="Зачем FFmpeg dryRun и Contact-Sheets?"
            what="Опрашивает локально установленный ffmpeg в контейнере, формирует безопасный dryRun-пайплайн NVENC/libx264, таймкоды Contact-Sheet и нормализацию EBU R128."
            why="Исключает порчу исходных видеофайлов и позволяет проверить команду рендера до запуска тяжёлой перекодировки."
          />

          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {['scrcpy_android_crash.mp4', 'demo_presentation_1080p.mp4', 'biomech_squat_60fps.mp4'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setVideoFile(preset)}
                className={`px-2 py-0.5 rounded border font-mono transition-colors ${
                  videoFile === preset
                    ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-blue-500'
                }`}
              >
                {preset}
              </button>
            ))}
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
              className="px-3.5 py-2 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap shrink-0"
            >
              Собрать dryRun + Contact-Sheet
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-[11px]">
            <label className="space-y-1">
              <span className="text-slate-500 block">Разрешение</span>
              <select
                aria-label="Целевое разрешение видео"
                value={videoResolution}
                onChange={(e) => setVideoResolution(e.target.value as '1280x720' | '1920x1080' | '3840x2160')}
                className="w-full px-2 py-1 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 font-mono text-slate-900 dark:text-slate-100"
              >
                <option value="1280x720">720p</option>
                <option value="1920x1080">1080p</option>
                <option value="3840x2160">4K</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 flex justify-between font-mono">
                <span>CQ/CRF</span>
                <span className="text-slate-900 dark:text-slate-100 font-semibold">{videoCrf}</span>
              </span>
              <input
                aria-label="Качество CRF для FFmpeg"
                type="range"
                min={16}
                max={32}
                value={videoCrf}
                onChange={(e) => setVideoCrf(Number(e.target.value))}
                className="w-full accent-emerald-600 mt-1"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-500 block">Contact-Sheet</span>
              <select
                aria-label="Сетка раскадровки Contact-Sheet"
                value={sheetGrid}
                onChange={(e) => setSheetGrid(e.target.value as '2x2' | '4x2')}
                className="w-full px-2 py-1 rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 font-mono text-slate-900 dark:text-slate-100"
              >
                <option value="2x2">2x2 (4 кадра)</option>
                <option value="4x2">4x2 (8 кадров)</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 pt-4 cursor-pointer text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={ebuR128}
                onChange={(e) => setEbuR128(e.target.checked)}
                className="rounded accent-emerald-600"
              />
              <span className="font-mono">EBU R128</span>
            </label>
          </div>

          {ffmpegPlan ? (
            <div className="space-y-2.5 text-xs">
              {ffmpegPlan.ffmpegVersion && (
                <div className="p-2.5 rounded bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200 space-y-0.5 font-mono text-[11px]">
                  <div>{ffmpegPlan.ffmpegVersion}</div>
                  {ffmpegPlan.ffprobeSummary && (
                    <div className="font-semibold">ffprobe: {ffmpegPlan.ffprobeSummary}</div>
                  )}
                  {ffmpegPlan.detectedEncoders && ffmpegPlan.detectedEncoders.length > 0 && (
                    <div>Установленные кодеки: {ffmpegPlan.detectedEncoders.join(', ')}</div>
                  )}
                  {ffmpegPlan.hwAccelNote && (
                    <div className="font-sans text-slate-700 dark:text-slate-300">{ffmpegPlan.hwAccelNote}</div>
                  )}
                </div>
              )}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono text-slate-500">
                    Кадров: {ffmpegPlan.contactSheetFrames.length} · VRAM: ~{ffmpegPlan.estimatedVramMb} МБ
                  </span>
                  <button
                    type="button"
                    onClick={handleDownloadFfmpegScript}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3 h-3" />
                    Скачать .sh
                  </button>
                </div>
                <pre className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 font-mono text-[11px] overflow-x-auto text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                  {ffmpegPlan.dryRunCommand}
                </pre>
              </div>
              <div className={`grid gap-2 ${ffmpegPlan.contactSheetFrames.length > 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'}`}>
                {ffmpegPlan.contactSheetFrames.map((fr) => (
                  <div key={fr.timecode} className="p-2 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-1">
                    {fr.pngDataUrl && (
                      <img src={fr.pngDataUrl} alt={fr.scene} className="w-full h-16 object-cover rounded border border-slate-700" />
                    )}
                    <div className="font-mono font-semibold text-blue-600 dark:text-blue-400">{fr.timecode}</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">{fr.scene}{fr.bytes ? ` · ${fr.bytes} Б` : ''}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (() => {
            const safeOut = videoFile.replace(/\.[^.]+$/, '') + `_${videoResolution}_${videoCodec}.mp4`;
            const previewCmd = [
              `ffmpeg -y -i "${videoFile}"`,
              `-vf "scale=${videoResolution.replace('x', ':')}:flags=lanczos"`,
              `-c:v ${videoCodec} -cq ${videoCrf} -preset p5`,
              ebuR128 ? '-af "loudnorm=I=-14:TP=-1.5:LRA=11" -c:a aac -b:a 192k' : '-c:a copy',
              `"out/${safeOut}"`,
            ].join(' ');
            const sheetCmd = `ffmpeg -i "${videoFile}" -vf "fps=1/5,scale=320:-1,tile=${sheetGrid}" "out/${videoFile.replace(/\.[^.]+$/, '')}_sheet.png"`;
            return (
              <div className="space-y-2 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Предпросмотр dryRun-команды (до запуска)</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(`${previewCmd}\n${sheetCmd}`);
                      setFfmpegCopied(true);
                      window.setTimeout(() => setFfmpegCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {ffmpegCopied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    {ffmpegCopied ? 'Скопировано' : 'Копировать'}
                  </button>
                </div>
                <pre className="p-2.5 rounded bg-slate-950 text-emerald-300 font-mono overflow-x-auto whitespace-pre-wrap leading-relaxed">
                  {previewCmd}{'\n'}{sheetCmd}
                </pre>
              </div>
            );
          })()}
        </div>
      </section>
      )}
    </div>
  );
};
