import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  Download,
  FlaskConical,
  Layers,
  PauseCircle,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  SlidersHorizontal,
  Terminal,
  Trash2,
} from 'lucide-react';
import { apiPost, type OmniAppState } from '../api/client';
import { ExplainDisclosure } from './ExplainDisclosure';
import {
  formatTracePreviewForModel,
  type DistillTraceRecord,
  type PortableDistillPackage,
  type ShadowExamResult,
  type TargetModelFamily,
} from '../engine/distill_slides_science';

interface Props {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
}

type DistillTab = 'pipeline' | 'collector' | 'loras' | 'dataset';
type DomainTag = 'rust_core' | 'flutter_ui' | 'mcp_toolcall' | '3d_media' | 'slides' | 'general';

const TARGET_MODELS: Array<{ value: TargetModelFamily; label: string; baseModel: string; vramGb: number }> = [
  { value: 'qwen_chatml', label: 'Qwen2.5-Coder / Qwen3 (ChatML)', baseModel: 'Qwen3-Coder-7B-Q4_K_M', vramGb: 4.5 },
  { value: 'gemma3', label: 'Gemma 3 (4B / 12B)', baseModel: 'Gemma-3-4B-IT-Q4_K_M', vramGb: 3.1 },
  { value: 'llama3_instruct', label: 'Llama 3.2 / 3.3 Instruct', baseModel: 'Llama-3.2-3B-Instruct-Q4_K_M', vramGb: 2.3 },
  { value: 'deepseek_coder', label: 'DeepSeek-Coder V2 Lite', baseModel: 'DeepSeek-Coder-6.7B-Q4_K_M', vramGb: 4.2 },
];

const TRACE_PRESETS: Array<{
  label: string;
  domainTag: DomainTag;
  teacherModel: string;
  kind: 'orpo_correction' | 'sft_golden';
  privacyScope: 'STANDARD_CLOUD_ALLOWED' | 'AIRGAPPED_LOCAL_ONLY';
  prompt: string;
  chosen: string;
  rejected: string;
}> = [
  {
    label: 'Rust unwrap → Result',
    domainTag: 'rust_core',
    teacherModel: 'claude-opus',
    kind: 'orpo_correction',
    privacyScope: 'STANDARD_CLOUD_ALLOWED',
    prompt: 'Замени небезопасный .unwrap() при чтении конфига (token=sk-testsecret99999).',
    chosen: 'Используй `fs::read_to_string(path).map_err(CoreError::Io)?` без паники и без утечки секретов.',
    rejected: 'fs::read_to_string(path).unwrap()',
  },
  {
    label: 'Flutter RenderFlex',
    domainTag: 'flutter_ui',
    teacherModel: 'google-antigravity',
    kind: 'orpo_correction',
    privacyScope: 'STANDARD_CLOUD_ALLOWED',
    prompt: 'Устрани RenderFlex overflow в горизонтальной панели кнопок на экране 390px.',
    chosen: 'Оберни подписи в `Expanded`/`Flexible` с `maxLines: 1, overflow: TextOverflow.ellipsis` или используй `Wrap(spacing: 8)`.',
    rejected: 'Row(children: [Text("Очень длинный заголовок"), ElevatedButton(...)])',
  },
  {
    label: 'MCP JSON-RPC Guard',
    domainTag: 'mcp_toolcall',
    teacherModel: 'openai-codex',
    kind: 'sft_golden',
    privacyScope: 'AIRGAPPED_LOCAL_ONLY',
    prompt: 'Сформируй безопасный вызов MCP tools/call с проверкой path traversal.',
    chosen: 'Канонизируй путь через `path.resolve(root, rel)` и отклоняй любой выход за `root + path.sep` до чтения файла.',
    rejected: '',
  },
];

const SECRET_PREVIEW_RE = /(sk-[a-zA-Z0-9_-]{8,}|ghp_[a-zA-Z0-9]{10,}|AIza[0-9A-Za-z_-]{10,}|Bearer\s+[a-zA-Z0-9._-]{12,})/g;
const PAGE_SIZE = 10;
const VRAM_BUDGET_GB = 5.2;

export const DistillView: React.FC<Props> = ({ state, onRefresh }) => {
  const [activeTab, setActiveTab] = useState<DistillTab>('pipeline');

  // Trace collector state
  const [teacherModel, setTeacherModel] = useState('claude-opus');
  const [domainTag, setDomainTag] = useState<DomainTag>('rust_core');
  const [kind, setKind] = useState<'orpo_correction' | 'sft_golden'>('orpo_correction');
  const [traceScope, setTraceScope] = useState<'STANDARD_CLOUD_ALLOWED' | 'AIRGAPPED_LOCAL_ONLY'>('STANDARD_CLOUD_ALLOWED');
  const [prompt, setPrompt] = useState(TRACE_PRESETS[0].prompt);
  const [chosen, setChosen] = useState(TRACE_PRESETS[0].chosen);
  const [rejected, setRejected] = useState(TRACE_PRESETS[0].rejected);

  // Re-compile & Model-Swap state
  const [targetTemplate, setTargetTemplate] = useState<TargetModelFamily>('gemma3');
  const [compiledResult, setCompiledResult] = useState<{
    pkg: PortableDistillPackage;
    targetModel: TargetModelFamily;
    compiled: Array<{ id: string; kind: string; renderedPrompt: string }>;
    diskBundle?: { archivePath: string; bytes: number };
  } | null>(null);

  // Training & Shadow Exam state
  const [examResult, setExamResult] = useState<ShadowExamResult | null>(null);
  const [sidecarSmoke, setSidecarSmoke] = useState<{ ok: boolean; output?: Record<string, unknown>; error?: string } | null>(null);
  const [compileResult, setCompileResult] = useState<{
    ok: boolean;
    runDirRel?: string;
    manifest?: Record<string, unknown>;
    error?: string;
  } | null>(null);
  const [loraArtifactInfo, setLoraArtifactInfo] = useState<{
    diskArtifactPath: string;
    diskBytes: number;
    traceValidation?: { totalGeneral: number; syntaxCheckedCount: number; secretCleanCount: number };
  } | null>(null);

  // Dataset Explorer state
  const [dsQuery, setDsQuery] = useState('');
  const [dsDomain, setDsDomain] = useState<'ALL' | string>('ALL');
  const [dsKind, setDsKind] = useState<'ALL' | 'orpo_correction' | 'sft_golden'>('ALL');
  const [dsPrivacy, setDsPrivacy] = useState<'ALL' | 'STANDARD_CLOUD_ALLOWED' | 'AIRGAPPED_LOCAL_ONLY'>('ALL');
  const [dsPage, setDsPage] = useState(1);
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [inspectorViewMode, setInspectorViewMode] = useState<'diff' | 'tokenized'>('diff');

  // QLoRA Hyperparameters
  const [loraRank, setLoraRank] = useState(16);
  const [loraAlpha, setLoraAlpha] = useState(32);
  const [epochs, setEpochs] = useState(3);
  const [learningRate, setLearningRate] = useState(0.0002);
  const [batchSize, setBatchSize] = useState(2);
  const [maxSeqLen, setMaxSeqLen] = useState(2048);
  const [replayRatio, setReplayRatio] = useState(0.25);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loraCmdCopied, setLoraCmdCopied] = useState(false);

  const stats = useMemo(() => {
    const traces = state.distillTraces;
    const orpoCount = traces.filter((t) => t.kind === 'orpo_correction').length;
    const sftCount = traces.filter((t) => t.kind === 'sft_golden').length;
    const airgapCount = traces.filter((t) => t.privacyScope === 'AIRGAPPED_LOCAL_ONLY').length;
    const activeLora = state.loras.find((l) => l.active) ?? null;
    const bestExam = state.loras.reduce((max, l) => Math.max(max, l.shadowExamScore), 0);
    const domainCounts = new Map<string, number>();
    const seenPrompts = new Set<string>();
    let duplicatePromptCount = 0;
    let totalChosenChars = 0;
    let secretCleanCount = 0;
    for (const t of traces) {
      domainCounts.set(t.domainTag, (domainCounts.get(t.domainTag) ?? 0) + 1);
      const pKey = (t.messages[0]?.content ?? '').trim().toLowerCase().slice(0, 160);
      if (pKey) {
        if (seenPrompts.has(pKey)) duplicatePromptCount += 1;
        else seenPrompts.add(pKey);
      }
      totalChosenChars += (t.chosen ?? '').length;
      const combined = `${t.messages[0]?.content ?? ''}\n${t.chosen ?? ''}\n${t.rejected ?? ''}`;
      if (!SECRET_PREVIEW_RE.test(combined)) secretCleanCount += 1;
      SECRET_PREVIEW_RE.lastIndex = 0;
    }
    const sortedDomains = Array.from(domainCounts.entries()).sort((a, b) => b[1] - a[1]);
    const topDomainSharePct =
      traces.length > 0 && sortedDomains[0] ? Math.round((sortedDomains[0][1] / traces.length) * 100) : 0;
    const avgChosenTokens = traces.length > 0 ? Math.max(1, Math.round(totalChosenChars / traces.length / 4)) : 0;
    const cleanPct = traces.length > 0 ? Math.round((secretCleanCount / traces.length) * 100) : 100;
    return {
      total: traces.length,
      orpoCount,
      sftCount,
      airgapCount,
      activeLora,
      bestExam,
      domains: sortedDomains,
      duplicatePromptCount,
      avgChosenTokens,
      cleanPct,
      topDomainSharePct,
    };
  }, [state.distillTraces, state.loras]);

  const secretMatches = useMemo(() => {
    const combined = `${prompt}\n${chosen}\n${rejected}`;
    return combined.match(SECRET_PREVIEW_RE) ?? [];
  }, [prompt, chosen, rejected]);

  const filteredTraces = useMemo(() => {
    const q = dsQuery.trim().toLowerCase();
    return state.distillTraces.filter((tr) => {
      if (dsDomain !== 'ALL' && tr.domainTag !== dsDomain) return false;
      if (dsKind !== 'ALL' && tr.kind !== dsKind) return false;
      if (dsPrivacy !== 'ALL' && tr.privacyScope !== dsPrivacy) return false;
      if (!q) return true;
      const hay = `${tr.id} ${tr.teacherModel} ${tr.domainTag} ${tr.messages[0]?.content ?? ''} ${tr.chosen} ${tr.rejected ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [state.distillTraces, dsDomain, dsKind, dsPrivacy, dsQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredTraces.length / PAGE_SIZE));
  const safePage = Math.min(dsPage, totalPages);
  const pagedTraces = filteredTraces.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const inspectedTrace = useMemo(() => {
    if (selectedTraceId) {
      const exact = filteredTraces.find((t) => t.id === selectedTraceId);
      if (exact) return exact;
    }
    return pagedTraces[0] ?? filteredTraces[0] ?? null;
  }, [selectedTraceId, pagedTraces, filteredTraces]);

  const selectedModelMeta = TARGET_MODELS.find((m) => m.value === targetTemplate) ?? TARGET_MODELS[0];
  const activeLoraVramGb = stats.activeLora ? Number((stats.activeLora.sizeMb / 1024).toFixed(2)) : 0;
  const totalVramGb = Number((selectedModelMeta.vramGb + activeLoraVramGb + 0.35).toFixed(2));
  const vramPct = Math.min(100, Math.round((totalVramGb / VRAM_BUDGET_GB) * 100));

  const liveTemplatePreview = useMemo(() => {
    const sampleTrace: DistillTraceRecord = state.distillTraces[0] ?? {
      id: 'preview-trace-01',
      timestamp: new Date().toISOString(),
      domainTag: 'rust_core',
      privacyScope: 'STANDARD_CLOUD_ALLOWED',
      teacherModel: teacherModel || 'claude-opus',
      kind,
      canonicalSystem: 'Ты — инженер OmniAgents OS. Пиши чистый, типобезопасный код без .unwrap() и утечек секретов.',
      activeToolsSchema: ['omni_rg_search', 'omni_dcg_evaluate'],
      messages: [{ role: 'user', content: prompt }],
      chosen,
      rejected: kind === 'orpo_correction' ? rejected : undefined,
      verification: { stopGatesPassed: true, userApproved: true, qualityScore: 0.94 },
    };
    return formatTracePreviewForModel(sampleTrace, targetTemplate);
  }, [state.distillTraces, teacherModel, kind, prompt, chosen, rejected, targetTemplate]);

  const applyPreset = (p: (typeof TRACE_PRESETS)[number]) => {
    setDomainTag(p.domainTag);
    setTeacherModel(p.teacherModel);
    setKind(p.kind);
    setTraceScope(p.privacyScope);
    setPrompt(p.prompt);
    setChosen(p.chosen);
    setRejected(p.rejected);
    setNotice(`Применён шаблон трассы «${p.label}».`);
    setError(null);
  };

  const handleCollectTrace = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await apiPost<{ redactedSecrets: number }>('/api/distill/collect', {
        domainTag,
        teacherModel,
        kind,
        privacyScope: traceScope,
        prompt,
        chosen,
        rejected: kind === 'orpo_correction' ? rejected : undefined,
      });
      setNotice(
        `Трасса добавлена в каноническую базу OmniDistill (${kind}). Gitleaks-санитайзер вырезал секретов: ${res.redactedSecrets}.`,
      );
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRecompile = async (testAirgapViolation = false) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await apiPost<{
        pkg: PortableDistillPackage;
        targetModel: TargetModelFamily;
        compiled: Array<{ id: string; kind: string; renderedPrompt: string }>;
        diskBundle?: { archivePath: string; bytes: number };
      }>('/api/distill/recompile', {
        targetModel: targetTemplate,
        testAirgapViolation,
      });
      setCompiledResult(res);
      setActiveTab('pipeline');
      const diskNote = res.diskBundle ? ` Записан архив: ${res.diskBundle.archivePath} (${res.diskBundle.bytes} Б).` : '';
      setNotice(
        `Пакет ${res.pkg.filename} (${res.pkg.recordCount} записей, Replay Buffer 25%: ${res.pkg.replayBufferCount}) перекомпилирован под ${res.targetModel}.${diskNote}`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPortable = () => {
    if (!compiledResult) return;
    const blob = new Blob([compiledResult.pkg.jsonlPayload], { type: 'application/jsonl' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = compiledResult.pkg.filename.replace('.zst', '.jsonl');
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTrainAndExam = async (preemptTest = false) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (preemptTest) {
        const res = await apiPost<{ message: string }>('/api/distill/train-and-exam', { preemptTest: true });
        setNotice(res.message);
      } else {
        const res = await apiPost<{
          exam: ShadowExamResult;
          lora: { filename: string };
          sidecarResult?: { ok: boolean; output?: Record<string, unknown>; error?: string };
          compileResult?: { ok: boolean; runDirRel?: string; manifest?: Record<string, unknown>; error?: string };
          traceValidation?: { totalGeneral: number; syntaxCheckedCount: number; secretCleanCount: number };
          diskArtifactPath?: string;
          diskBytes?: number;
        }>('/api/distill/train-and-exam', {
          baseModel: selectedModelMeta.baseModel,
          template: targetTemplate,
          domain: domainTag,
          hyperparams: { loraRank, loraAlpha, epochs, learningRate, batchSize, maxSeqLen, replayRatio },
        });
        setExamResult(res.exam);
        setSidecarSmoke(res.sidecarResult ?? null);
        setCompileResult(res.compileResult ?? null);
        setLoraArtifactInfo(
          res.diskArtifactPath
            ? {
                diskArtifactPath: res.diskArtifactPath,
                diskBytes: res.diskBytes ?? 0,
                traceValidation: res.traceValidation,
              }
            : null,
        );
        setActiveTab('pipeline');
        setNotice(`Контур 2 QLoRA (<=5.2 ГБ VRAM) завершён -> ${res.lora.filename} (${res.diskBytes ?? 0} Б). ${res.exam.verdict}`);
      }
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleActivateLora = async (loraId: string) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await apiPost('/api/distill/activate-lora', { loraId });
      setNotice('Адаптер горячо переключён в llama.cpp (--lora) без перезапуска службы.');
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTrace = async (traceId: string) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/distill/traces/${encodeURIComponent(traceId)}`, { method: 'DELETE' });
      const json = (await res.json()) as { ok?: boolean; error?: string; total?: number };
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setNotice(`Трасса ${traceId} удалена из канонического датасета (осталось: ${json.total ?? 0}).`);
      if (selectedTraceId === traceId) setSelectedTraceId(null);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleExportFilteredDataset = () => {
    if (filteredTraces.length === 0) return;
    const jsonl = filteredTraces.map((tr) => JSON.stringify(tr)).join('\n');
    const blob = new Blob([jsonl], { type: 'application/jsonl' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omnidistill-filtered-${filteredTraces.length}.jsonl`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(`Экспортировано ${filteredTraces.length} трасс в omnidistill-filtered-${filteredTraces.length}.jsonl.`);
  };

  const handleExportFilteredCsv = () => {
    if (filteredTraces.length === 0) return;
    const esc = (v: string | number | undefined) => `"${String(v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
    const header = ['id', 'timestamp', 'kind', 'domainTag', 'privacyScope', 'teacherModel', 'prompt', 'chosen', 'rejected', 'qualityScore'].join(',');
    const rows = filteredTraces.map((tr) =>
      [
        esc(tr.id),
        esc(tr.timestamp),
        esc(tr.kind),
        esc(tr.domainTag),
        esc(tr.privacyScope),
        esc(tr.teacherModel),
        esc(tr.messages[0]?.content ?? ''),
        esc(tr.chosen),
        esc(tr.rejected ?? ''),
        esc(tr.verification?.qualityScore ?? ''),
      ].join(','),
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omnidistill-filtered-${filteredTraces.length}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(`Экспортировано ${filteredTraces.length} трасс в omnidistill-filtered-${filteredTraces.length}.csv.`);
  };

  const handleHarvestLiveSessions = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await apiPost<{
        ok: boolean;
        harvestedCount: number;
        redactedSecrets: number;
      }>('/api/distill/harvest-session', {});
      setNotice(
        `Импортировано ${res.harvestedCount} золотых трасс из живых сессий агентов (gitleaks скрыл секретов: ${res.redactedSecrets}).`,
      );
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: DistillTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: string }> = [
    { id: 'pipeline', label: 'Пайплайн & Обучение', icon: FlaskConical, badge: examResult ? (examResult.passed ? 'PASS' : 'FAIL') : undefined },
    { id: 'collector', label: 'Сборщик трасс', icon: Plus, badge: secretMatches.length > 0 ? `${secretMatches.length} скр.` : undefined },
    { id: 'loras', label: 'LoRA & Модели', icon: Layers, badge: `${state.loras.length}` },
    { id: 'dataset', label: 'Датасет', icon: Database, badge: `${state.distillTraces.length}` },
  ];

  return (
    <div className="space-y-4">
      {/* Workspace Sub-Navigation + Inline Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-2 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Разделы OmniDistill Studio">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {t.badge && (
                  <span
                    className={`px-1.5 py-0.5 text-[10px] font-mono rounded ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Inline Tabular Telemetry (Zero-Pill Discipline) */}
        <div className="hidden xl:flex items-center gap-2.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          <button
            type="button"
            onClick={() => {
              setDsKind('ALL');
              setDsPrivacy('ALL');
              setActiveTab('dataset');
            }}
            className="hover:text-blue-500 transition-colors"
          >
            Трасс: <strong className="text-slate-900 dark:text-slate-100">{stats.total}</strong> ({stats.orpoCount} ORPO / {stats.sftCount} SFT)
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => {
              setDsPrivacy('AIRGAPPED_LOCAL_ONLY');
              setDsPage(1);
              setActiveTab('dataset');
            }}
            className="hover:text-amber-500 transition-colors"
          >
            AIRGAPPED: <strong className="text-amber-600 dark:text-amber-400">{stats.airgapCount}</strong>
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => setActiveTab('loras')} className="hover:text-emerald-500 transition-colors">
            Exam: <strong className="text-emerald-600 dark:text-emerald-400">{(stats.bestExam * 100).toFixed(1)}%</strong>
          </button>
          <span aria-hidden="true">·</span>
          <span className={totalVramGb > VRAM_BUDGET_GB ? 'text-red-500 font-semibold' : 'text-slate-600 dark:text-slate-300'}>
            VRAM {totalVramGb}/{VRAM_BUDGET_GB} ГБ
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleHarvestLiveSessions()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-emerald-500/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Импорт из сессий
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRecompile(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-amber-400/60 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 disabled:opacity-50 whitespace-nowrap"
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Тест AIRGAPPED
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" className="px-4 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="px-4 py-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {/* TAB 1: Pipeline & Training */}
      {activeTab === 'pipeline' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="space-y-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Переносимое обучение .omnidistill.zst (Model-Swap Re-Compile)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Датасет хранится без привязки к токенизатору: при смене локальной модели перекомпиляция и QLoRA в 1 клик.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Целевая локальная модель для перекомпиляции"
                  value={targetTemplate}
                  onChange={(e) => setTargetTemplate(e.target.value as TargetModelFamily)}
                  className="max-w-[210px] px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {TARGET_MODELS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label} (~{m.vramGb} ГБ)
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRecompile(false)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Перекомпилировать
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTrainAndExam(false)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  QLoRA + Exam
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleTrainAndExam(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950 disabled:opacity-50 whitespace-nowrap"
                >
                  <PauseCircle className="w-3.5 h-3.5" />
                  Preemption &lt;3 с
                </button>
              </div>
            </div>

              <ExplainDisclosure
              compact
              title="Зачем Model-Swap Re-Compile, Shadow Exam и Preemption <3 с?"
              what="Хранит обучающие трассы без привязки к токенизатору, перекомпилирует их под Qwen3 / Gemma 3 / Llama 3.2 (с Replay Buffer 25%), гоняет Python trainer.py и проверяет качество через Shadow Exam."
              why="При выходе новой локальной модели опыт не сгорает, потолок RTX 3060 (5.2 ГБ VRAM) соблюдается, а слабый адаптер отклоняется автоматически."
            />

            {/* Real QLoRA Hyperparameters Configurator */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  Гиперпараметры QLoRA (записываются в GGUF-манифест)
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  r={loraRank} · α={loraAlpha} · ep={epochs} · lr={learningRate} · replay={Math.round(replayRatio * 100)}%
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                <label className="space-y-0.5 text-[11px] text-slate-500">
                  <span>LoRA r</span>
                  <select value={loraRank} onChange={(e) => setLoraRank(Number(e.target.value))} className="w-full px-2 py-1 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                    {[8, 16, 32, 64].map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </label>
                <label className="space-y-0.5 text-[11px] text-slate-500">
                  <span>Alpha α</span>
                  <select value={loraAlpha} onChange={(e) => setLoraAlpha(Number(e.target.value))} className="w-full px-2 py-1 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                    {[16, 32, 64, 128].map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </label>
                <label className="space-y-0.5 text-[11px] text-slate-500">
                  <span>Epochs</span>
                  <select value={epochs} onChange={(e) => setEpochs(Number(e.target.value))} className="w-full px-2 py-1 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                    {[1, 2, 3, 5].map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </label>
                <label className="space-y-0.5 text-[11px] text-slate-500">
                  <span>LR</span>
                  <select value={learningRate} onChange={(e) => setLearningRate(Number(e.target.value))} className="w-full px-2 py-1 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                    {[0.0001, 0.0002, 0.0003, 0.0005].map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </label>
                <label className="space-y-0.5 text-[11px] text-slate-500">
                  <span>Batch</span>
                  <select value={batchSize} onChange={(e) => setBatchSize(Number(e.target.value))} className="w-full px-2 py-1 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                    {[1, 2, 4, 8].map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </label>
                <label className="space-y-0.5 text-[11px] text-slate-500">
                  <span>Seq Len</span>
                  <select value={maxSeqLen} onChange={(e) => setMaxSeqLen(Number(e.target.value))} className="w-full px-2 py-1 font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100">
                    {[1024, 2048, 4096].map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                </label>
              </div>
              <label className="flex items-center gap-3 text-[11px] text-slate-500">
                <span className="whitespace-nowrap">Replay Buffer ({Math.round(replayRatio * 100)}%)</span>
                <input
                  type="range"
                  min={0.1}
                  max={0.5}
                  step={0.05}
                  value={replayRatio}
                  onChange={(e) => setReplayRatio(Number(e.target.value))}
                  className="flex-1 accent-blue-600"
                />
              </label>
            </div>

            {!compiledResult && !examResult && !compileResult && (
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-semibold text-slate-800 dark:text-slate-200">
                    Живой предпросмотр шаблона (<span className="font-mono text-blue-600 dark:text-blue-400">{selectedModelMeta.baseModel}</span> · {targetTemplate})
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">
                    Трасса #{liveTemplatePreview.id} · {liveTemplatePreview.kind}
                  </span>
                </div>
                <pre className="p-3 rounded bg-slate-950 text-emerald-300 border border-slate-800 text-[11px] font-mono overflow-x-auto max-h-48 whitespace-pre-wrap">
                  {liveTemplatePreview.renderedPrompt}
                </pre>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>При переключении модели сверху шаблон токенизации перестраивается мгновенно без пересборки датасета.</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRecompile(false)}
                      className="px-2.5 py-1 rounded bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-50"
                    >
                      Собрать .omnidistill.zst
                    </button>
                  </div>
                </div>
              </div>
            )}

            {compiledResult && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-mono text-slate-700 dark:text-slate-300">
                    {compiledResult.pkg.filename} · BLAKE3: {compiledResult.pkg.blake3Manifest.slice(0, 16)}… · SFT: {compiledResult.pkg.sftCount} · ORPO: {compiledResult.pkg.orpoCount} · Replay: {compiledResult.pkg.replayBufferCount}
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadPortable}
                    className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Скачать .jsonl
                  </button>
                </div>
                <pre className="p-3 rounded bg-slate-950 text-emerald-300 border border-slate-800 text-[11px] font-mono overflow-x-auto max-h-56 whitespace-pre-wrap">
                  {compiledResult.compiled[0]?.renderedPrompt}
                </pre>
              </div>
            )}

            {examResult && (
              <div className="p-4 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-500">Shadow Exam Gate:</span>
                    <span className={`font-mono font-bold ${examResult.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                      {examResult.passed ? 'СДАН' : 'ОТКЛОНЁН'}
                    </span>
                    <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {(examResult.baselineScore * 100).toFixed(1)}% → {(examResult.candidateScore * 100).toFixed(1)}%
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">{examResult.tasksEvaluated} задач</span>
                </div>
                <div className="space-y-2">
                  {[
                    { label: 'Компиляция Rust', val: examResult.breakdown.rustCompilePassPct },
                    { label: 'Точность MCP tools', val: examResult.breakdown.mcpToolAccuracyPct },
                    { label: 'Валидность unified diff', val: examResult.breakdown.unifiedDiffValidityPct },
                    { label: 'Итоговый Score (после)', val: Number((examResult.candidateScore * 100).toFixed(1)) },
                  ].map((bar) => (
                    <div key={bar.label} className="space-y-0.5 text-[11px]">
                      <div className="flex justify-between font-mono text-slate-600 dark:text-slate-300">
                        <span>{bar.label}</span>
                        <span className="tabular-nums">{bar.val}%</span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-blue-600 dark:bg-blue-500 rounded-full transition-all" style={{ width: `${Math.min(100, Math.max(0, bar.val))}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {compileResult && (
              <div className={`p-3 rounded-lg border text-xs font-mono space-y-1.5 ${compileResult.ok ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200' : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'}`}>
                <div className="font-sans font-semibold">
                  trainer.py ({compileResult.ok ? 'OK' : 'FAIL'}){compileResult.runDirRel ? ` → ${compileResult.runDirRel}` : ''}
                </div>
                {compileResult.manifest ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                    <div>Записей: {String(compileResult.manifest.records_compiled ?? 0)}</div>
                    <div>
                      Гигиена: dup={String((compileResult.manifest.hygiene as Record<string, unknown> | undefined)?.duplicates_dropped ?? 0)}, sec={String((compileResult.manifest.hygiene as Record<string, unknown> | undefined)?.redacted_secrets ?? 0)}, airgap={String((compileResult.manifest.hygiene as Record<string, unknown> | undefined)?.airgap_blocked ?? 0)}
                    </div>
                    <div className="truncate">Zstd: {compileResult.manifest.compiled_zst_file ? `${String(compileResult.manifest.compiled_zst_file)} (${String(compileResult.manifest.compiled_zst_bytes ?? 0)} Б)` : '—'}</div>
                    <div className="truncate">Parquet: {compileResult.manifest.compiled_parquet_file ? String(compileResult.manifest.compiled_parquet_file) : '—'}</div>
                    <div className="truncate">SHA256: {String(compileResult.manifest.compiled_sha256 ?? '').slice(0, 24)}…</div>
                    {loraArtifactInfo && (
                      <div className="truncate">LoRA: {loraArtifactInfo.diskArtifactPath} ({loraArtifactInfo.diskBytes} Б)</div>
                    )}
                  </div>
                ) : (
                  <div>{compileResult.error}</div>
                )}
              </div>
            )}

            {sidecarSmoke && (
              <pre className="p-3 rounded bg-slate-950 text-emerald-400 border border-slate-800 text-[11px] font-mono overflow-x-auto max-h-48">
                {`python3 sidecar/omni-distill-trainer/trainer.py --smoke (${sidecarSmoke.ok ? 'EXIT 0' : 'FAIL'}):\n${JSON.stringify(sidecarSmoke.output ?? sidecarSmoke.error, null, 2)}`}
              </pre>
            )}
          </div>

          {/* Right sidebar: VRAM RTX 3060 + Epoch/Exam Trajectory + Domain coverage + Active LoRA */}
          <div className="lg:col-span-4 space-y-4">
            {/* VRAM RTX 3060 Stacked Quota */}
            <div className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100">
                <span>Бюджет VRAM · RTX 3060</span>
                <span className={`font-mono tabular-nums ${totalVramGb > VRAM_BUDGET_GB ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400'}`}>
                  {totalVramGb} / {VRAM_BUDGET_GB} ГБ ({vramPct}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                <div
                  className="h-full bg-blue-600"
                  style={{ width: `${Math.min(100, Math.round((selectedModelMeta.vramGb / VRAM_BUDGET_GB) * 100))}%` }}
                  title={`База Q4_K_M: ${selectedModelMeta.vramGb} ГБ`}
                />
                <div
                  className="h-full bg-emerald-500"
                  style={{ width: `${Math.min(100, Math.round((activeLoraVramGb / VRAM_BUDGET_GB) * 100))}%` }}
                  title={`LoRA адаптер: ${activeLoraVramGb} ГБ`}
                />
                <div
                  className="h-full bg-amber-500"
                  style={{ width: `${Math.min(100, Math.round((0.35 / VRAM_BUDGET_GB) * 100))}%` }}
                  title="KV Cache / Overhead: 0.35 ГБ"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                <span>База {selectedModelMeta.vramGb} ГБ · LoRA {activeLoraVramGb} ГБ</span>
                <span>KV +0.35 ГБ</span>
              </div>
            </div>

            {/* Shadow Exam & Epoch Convergence SVG Chart */}
            <div className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100">
                <span>Траектория сходимости (Loss & Exam)</span>
                <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {examResult
                    ? `${(examResult.baselineScore * 100).toFixed(0)}% → ${(examResult.candidateScore * 100).toFixed(0)}%`
                    : `Лидер ${(stats.bestExam * 100).toFixed(1)}%`}
                </span>
              </div>
              {(() => {
                const baselinePct = examResult ? examResult.baselineScore * 100 : 62;
                const peakPct = examResult ? examResult.candidateScore * 100 : stats.bestExam * 100 || 88;
                const curvePoints = Array.from({ length: Math.max(3, epochs + 1) }, (_, idx) => {
                  const ratio = idx / Math.max(1, epochs);
                  const score = baselinePct + (peakPct - baselinePct) * (1 - Math.pow(1 - ratio, 1.7));
                  const loss = 1.85 * Math.pow(0.42, ratio * (loraRank >= 16 ? 1.15 : 0.9));
                  return { epoch: idx, score, loss };
                });
                const w = 260;
                const h = 76;
                const examPath = curvePoints
                  .map((pt, i) => {
                    const x = (i / Math.max(1, curvePoints.length - 1)) * (w - 20) + 10;
                    const y = h - 10 - ((Math.min(100, Math.max(40, pt.score)) - 40) / 60) * (h - 22);
                    return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                  })
                  .join(' ');
                const lossPath = curvePoints
                  .map((pt, i) => {
                    const x = (i / Math.max(1, curvePoints.length - 1)) * (w - 20) + 10;
                    const y = h - 10 - (Math.min(2, pt.loss) / 2) * (h - 22);
                    return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                  })
                  .join(' ');
                const lastPt = curvePoints[curvePoints.length - 1];
                return (
                  <div className="space-y-1.5">
                    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-20 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800">
                      <line x1="10" y1="38" x2={w - 10} y2="38" stroke="currentColor" strokeDasharray="3 3" className="text-slate-300 dark:text-slate-700" strokeWidth="1" />
                      <path d={lossPath} fill="none" stroke="#f59e0b" strokeWidth="1.75" strokeDasharray="4 2" />
                      <path d={examPath} fill="none" stroke="#10b981" strokeWidth="2.25" strokeLinecap="round" />
                      {curvePoints.map((pt, i) => {
                        const x = (i / Math.max(1, curvePoints.length - 1)) * (w - 20) + 10;
                        const y = h - 10 - ((Math.min(100, Math.max(40, pt.score)) - 40) / 60) * (h - 22);
                        return <circle key={pt.epoch} cx={x} cy={y} r="2.5" fill="#10b981" />;
                      })}
                    </svg>
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 tabular-nums">
                      <span className="text-emerald-600 dark:text-emerald-400">● Exam {lastPt.score.toFixed(1)}%</span>
                      <span className="text-amber-600 dark:text-amber-400">┄ ORPO Loss {lastPt.loss.toFixed(2)}</span>
                      <span>{epochs} эп.</span>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-900 dark:text-slate-100">
                <span>Покрытие доменов в датасете</span>
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
              </div>
              <div className="space-y-2">
                {stats.domains.map(([dom, cnt]) => {
                  const pct = stats.total > 0 ? Math.round((cnt / stats.total) * 100) : 0;
                  return (
                    <button
                      key={dom}
                      type="button"
                      onClick={() => {
                        setDsDomain(dom);
                        setDsPage(1);
                        setActiveTab('dataset');
                      }}
                      className="w-full text-left group"
                    >
                      <div className="flex justify-between text-[11px] font-mono mb-0.5">
                        <span className="text-slate-700 dark:text-slate-300 group-hover:text-blue-500">{dom}</span>
                        <span className="text-slate-500 tabular-nums">{cnt} ({pct}%)</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-blue-500 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Активный адаптер llama.cpp</div>
              {stats.activeLora ? (
                <div className="space-y-2 text-xs">
                  <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 break-all">{stats.activeLora.filename}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    База: {stats.activeLora.baseModel} · Домен: {stats.activeLora.domain} · {stats.activeLora.sizeMb} МБ · Exam {(stats.activeLora.shadowExamScore * 100).toFixed(1)}%
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('loras')}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    Переключить адаптер (--lora) →
                  </button>
                </div>
              ) : (
                <div className="text-xs text-slate-500">Адаптер не выбран.</div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* TAB 2: Golden Trace Collector */}
      {activeTab === 'collector' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Сборщик золотых трасс SFT / ORPO (Tier 2 → Local)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Секреты вырезаются gitleaks-фильтром до записи на диск.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TRACE_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className="px-2 py-1 text-[11px] rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleCollectTrace} className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select
                  aria-label="Учительская модель Tier 2"
                  value={teacherModel}
                  onChange={(e) => setTeacherModel(e.target.value)}
                  className="px-2 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="claude-opus">Claude Opus</option>
                  <option value="openai-codex">OpenAI Codex</option>
                  <option value="google-antigravity">Antigravity</option>
                  <option value="gemini-pro">Gemini Pro</option>
                </select>
                <select
                  aria-label="Домен адаптера"
                  value={domainTag}
                  onChange={(e) => setDomainTag(e.target.value as DomainTag)}
                  className="px-2 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="rust_core">rust_core</option>
                  <option value="flutter_ui">flutter_ui</option>
                  <option value="mcp_toolcall">mcp_toolcall</option>
                  <option value="3d_media">3d_media</option>
                  <option value="slides">slides</option>
                  <option value="general">general</option>
                </select>
                <select
                  aria-label="Тип пары обучения"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as typeof kind)}
                  className="px-2 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="orpo_correction">ORPO пара</option>
                  <option value="sft_golden">SFT Golden</option>
                </select>
                <select
                  aria-label="Контур приватности трассы"
                  value={traceScope}
                  onChange={(e) => setTraceScope(e.target.value as typeof traceScope)}
                  className="px-2 py-1.5 text-xs font-mono rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  <option value="STANDARD_CLOUD_ALLOWED">GENERAL</option>
                  <option value="AIRGAPPED_LOCAL_ONLY">AIRGAPPED</option>
                </select>
              </div>
              <div>
                <label htmlFor="distill-prompt" className="block text-xs text-slate-500 mb-1">Запрос (авто-санитизация gitleaks)</label>
                <input
                  id="distill-prompt"
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="distill-chosen" className="block text-xs text-slate-500 mb-1">Chosen (верифицированный ответ Tier 2)</label>
                <textarea
                  id="distill-chosen"
                  rows={3}
                  value={chosen}
                  onChange={(e) => setChosen(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
              </div>
              {kind === 'orpo_correction' && (
                <div>
                  <label htmlFor="distill-rejected" className="block text-xs text-slate-500 mb-1">Rejected (ошибка локальной модели)</label>
                  <input
                    id="distill-rejected"
                    type="text"
                    value={rejected}
                    onChange={(e) => setRejected(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Записать верифицированную трассу
              </button>
            </form>
          </div>

          <div className="lg:col-span-5 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              {secretMatches.length > 0 ? (
                <ShieldAlert className="w-4 h-4 text-amber-500" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
              )}
              <span>Предпросмотр Gitleaks-санитизации и шаблона</span>
            </div>
            <div className="text-[11px] text-slate-600 dark:text-slate-400">
              {secretMatches.length > 0
                ? `Найдено шаблонов секретов: ${secretMatches.length} — будут автоматически заменены на [REDACTED_SECRET].`
                : 'Секретных токенов во введённой трассе не обнаружено.'}
            </div>
            <pre className="p-3 rounded bg-slate-950 text-slate-200 border border-slate-800 text-[11px] font-mono whitespace-pre-wrap overflow-x-auto max-h-64">
{`[SCOPE: ${traceScope}] [${domainTag}] [${kind}]
USER:
${prompt.replace(SECRET_PREVIEW_RE, '[REDACTED_SECRET]')}

CHOSEN (${teacherModel}):
${chosen.replace(SECRET_PREVIEW_RE, '[REDACTED_SECRET]')}${kind === 'orpo_correction' ? `\n\nREJECTED:\n${rejected.replace(SECRET_PREVIEW_RE, '[REDACTED_SECRET]')}` : ''}`}
            </pre>
          </div>
        </section>
      )}

      {/* TAB 3: LoRA & Models */}
      {activeTab === 'loras' && (
        <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Доменные LoRA-адаптеры (--lora) и Android OTA (Q4_K_M)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Горячее переключение профильной экспертизы в llama.cpp без перезапуска сервера в рамках бюджета {VRAM_BUDGET_GB} ГБ VRAM.
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500">{state.loras.length} адаптеров</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {state.loras.map((lora) => (
              <div
                key={lora.id}
                className={`p-4 rounded-lg border space-y-2.5 ${
                  lora.active
                    ? 'bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-400/70 dark:border-emerald-700'
                    : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {lora.filename}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      База: {lora.baseModel} · Домен: {lora.domain}
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
                    {(lora.shadowExamScore * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full"
                    style={{ width: `${Math.min(100, Math.round(lora.shadowExamScore * 100))}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono text-slate-500">
                    {lora.sizeMb} МБ · OTA: {lora.androidOtaReady ? 'Wi-Fi/iroh готов' : 'только ПК'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`/api/distill/download-lora?id=${encodeURIComponent(lora.id)}`}
                      download={lora.filename}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Download className="w-3 h-3" />
                      .gguf
                    </a>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleActivateLora(lora.id)}
                      className={`px-3 py-1 text-xs font-medium rounded whitespace-nowrap ${
                        lora.active
                          ? 'bg-emerald-600 text-white'
                          : 'border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {lora.active ? 'Активен (--lora)' : 'Подключить'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Shadow Exam Side-by-Side Comparison + llama.cpp CLI Command Builder */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="lg:col-span-6 p-4 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <FlaskConical className="w-3.5 h-3.5 text-emerald-600" />
                  Сравнение адаптеров (Shadow Exam vs база)
                </h3>
                <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                  Лидер: {(stats.bestExam * 100).toFixed(1)}%
                </span>
              </div>
              <div className="space-y-2.5 text-[11px]">
                {state.loras.map((lora) => {
                  const pct = Math.min(100, Math.round(lora.shadowExamScore * 1000) / 10);
                  const prevPct = Math.min(100, Math.round((lora.previousScore || 0) * 1000) / 10);
                  const delta = Math.round((pct - prevPct) * 10) / 10;
                  return (
                    <div key={`cmp-${lora.id}`} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 font-mono">
                        <span className="truncate text-slate-800 dark:text-slate-200">
                          {lora.active ? '● ' : ''}{lora.domain} ({lora.sizeMb} МБ)
                        </span>
                        <span className="shrink-0 tabular-nums">
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">{pct.toFixed(1)}%</span>
                          <span className={`ml-1.5 ${delta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}`}>
                            {delta >= 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)}
                          </span>
                        </span>
                      </div>
                      <div className="relative h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="absolute inset-y-0 left-0 bg-slate-400/50 dark:bg-slate-600/60 rounded-full"
                          style={{ width: `${prevPct}%` }}
                          title={`Предыдущий балл: ${prevPct.toFixed(1)}%`}
                        />
                        <div
                          className={`relative h-full rounded-full ${lora.active ? 'bg-emerald-500' : 'bg-blue-500'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-[10px] font-mono text-slate-500">
                <span>Суммарно LoRA: {state.loras.reduce((s, l) => s + l.sizeMb, 0)} МБ</span>
                <span>Серый фон — previousScore · Потолок RTX 3060: {VRAM_BUDGET_GB} ГБ</span>
              </div>
            </div>

            <div className="lg:col-span-6 p-4 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-3 flex flex-col">
              {(() => {
                const active = stats.activeLora ?? state.loras[0] ?? null;
                const cliCmd = active
                  ? `llama-server \\\n  --model models/${active.baseModel}.gguf \\\n  --lora .omni/loras/${active.filename} \\\n  --ctx-size ${maxSeqLen} \\\n  --n-gpu-layers 99 \\\n  --flash-attn \\\n  --host 127.0.0.1 --port 8080`
                  : 'llama-server --model models/Qwen3-Coder-7B-Q4_K_M.gguf --ctx-size 4096 --n-gpu-layers 99';
                return (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                        <Terminal className="w-3.5 h-3.5 text-blue-600" />
                        Команда запуска llama.cpp (--lora)
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(cliCmd);
                          setLoraCmdCopied(true);
                          window.setTimeout(() => setLoraCmdCopied(false), 1800);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        {loraCmdCopied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                        {loraCmdCopied ? 'Скопировано' : 'Копировать'}
                      </button>
                    </div>
                    <pre className="p-3 rounded bg-slate-950 text-emerald-300 font-mono text-[11px] overflow-x-auto leading-relaxed whitespace-pre">
                      {cliCmd}
                    </pre>
                    {active && (
                      <div className="grid grid-cols-3 gap-2 text-[11px] font-mono mt-auto pt-1">
                        <div className="p-2 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                          <div className="text-[10px] text-slate-500">Шаблон</div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">{active.template}</div>
                        </div>
                        <div className="p-2 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                          <div className="text-[10px] text-slate-500">Размер</div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">{active.sizeMb} МБ</div>
                        </div>
                        <div className="p-2 rounded bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                          <div className="text-[10px] text-slate-500">OTA Android</div>
                          <div className={`font-semibold ${active.androidOtaReady ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                            {active.androidOtaReady ? 'Готов' : 'ПК-only'}
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </section>
      )}

      {/* TAB 4: Master-Detail Trace Dataset Inspector */}
      {activeTab === 'dataset' && (
        <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Поиск по записям датасета"
                value={dsQuery}
                onChange={(e) => {
                  setDsQuery(e.target.value);
                  setDsPage(1);
                }}
                placeholder="Поиск по ID, учителю, запросу, chosen/rejected..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              />
            </div>
            <select
              aria-label="Фильтр по домену"
              value={dsDomain}
              onChange={(e) => {
                setDsDomain(e.target.value);
                setDsPage(1);
              }}
              className="px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">Все домены</option>
              {stats.domains.map(([d]) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
            <select
              aria-label="Фильтр по типу"
              value={dsKind}
              onChange={(e) => {
                setDsKind(e.target.value as typeof dsKind);
                setDsPage(1);
              }}
              className="px-2.5 py-1.5 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">SFT + ORPO</option>
              <option value="orpo_correction">ORPO пары</option>
              <option value="sft_golden">SFT Golden</option>
            </select>
            <select
              aria-label="Фильтр по приватности"
              value={dsPrivacy}
              onChange={(e) => {
                setDsPrivacy(e.target.value as typeof dsPrivacy);
                setDsPage(1);
              }}
              className="px-2.5 py-1.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              <option value="ALL">Любой scope</option>
              <option value="STANDARD_CLOUD_ALLOWED">GENERAL</option>
              <option value="AIRGAPPED_LOCAL_ONLY">AIRGAPPED</option>
            </select>
            <button
              type="button"
              disabled={filteredTraces.length === 0}
              onClick={handleExportFilteredDataset}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-blue-500/50 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Экспорт .jsonl
            </button>
            <button
              type="button"
              disabled={filteredTraces.length === 0}
              onClick={handleExportFilteredCsv}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-emerald-500/50 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Экспорт .csv
            </button>
          </div>
          <div className="px-4 py-2 bg-slate-50 dark:bg-[#0B0F17] border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-600 dark:text-slate-300">
            <span>
              Дубликатов prompt: <strong className={stats.duplicatePromptCount > 0 ? 'text-amber-500' : 'text-emerald-500'}>{stats.duplicatePromptCount}</strong>
            </span>
            <span>
              Средний chosen: <strong className="text-slate-900 dark:text-slate-100">{stats.avgChosenTokens} ток.</strong>
            </span>
            <span>
              Чистота от секретов: <strong className={stats.cleanPct === 100 ? 'text-emerald-500' : 'text-red-500'}>{stats.cleanPct}%</strong>
            </span>
            <span>
              Баланс топ-домена: <strong className={stats.topDomainSharePct > 60 ? 'text-amber-500' : 'text-blue-500'}>{stats.topDomainSharePct}%</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
            {/* Master Trace List */}
            <div className="lg:col-span-5 flex flex-col">
              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
                {pagedTraces.map((tr) => {
                  const isSelected = inspectedTrace?.id === tr.id;
                  return (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => setSelectedTraceId(tr.id)}
                      className={`w-full text-left p-3.5 transition-colors block ${
                        isSelected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className={`font-semibold ${isSelected ? 'text-blue-600 dark:text-blue-400' : 'text-slate-900 dark:text-slate-100'}`}>
                          {tr.id} · {tr.domainTag}
                        </span>
                        <span className={tr.privacyScope === 'AIRGAPPED_LOCAL_ONLY' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500'}>
                          {tr.kind === 'orpo_correction' ? 'ORPO' : 'SFT'} · {tr.privacyScope === 'AIRGAPPED_LOCAL_ONLY' ? 'AIRGAP' : 'GEN'}
                        </span>
                      </div>
                      <div className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200 line-clamp-1">
                        {tr.messages[0]?.content || '—'}
                      </div>
                      <div className="mt-0.5 text-[11px] font-mono text-slate-500 truncate">
                        {tr.teacherModel} → {tr.chosen}
                      </div>
                    </button>
                  );
                })}
                {pagedTraces.length === 0 && (
                  <div className="py-12 text-center text-xs text-slate-500">
                    Нет записей под выбранные фильтры.
                  </div>
                )}
              </div>

              <div className="mt-auto px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                <span className="font-mono tabular-nums">
                  {pagedTraces.length} / {filteredTraces.length} (база {state.distillTraces.length})
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setDsPage((p) => Math.max(1, p - 1))}
                    className="p-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                    aria-label="Предыдущая страница"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono tabular-nums px-1">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setDsPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40"
                    aria-label="Следующая страница"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Detail Trace Inspector */}
            <div className="lg:col-span-7 p-4 bg-slate-50/40 dark:bg-[#0B0F17]/50 space-y-3">
              {inspectedTrace ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                        <span className="font-bold text-slate-900 dark:text-slate-100">{inspectedTrace.id}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-blue-600 dark:text-blue-400">{inspectedTrace.domainTag}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-600 dark:text-slate-300">{inspectedTrace.teacherModel}</span>
                        <span className="text-slate-400">·</span>
                        <span className={inspectedTrace.privacyScope === 'AIRGAPPED_LOCAL_ONLY' ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-slate-500'}>
                          {inspectedTrace.privacyScope === 'AIRGAPPED_LOCAL_ONLY' ? 'AIRGAPPED' : 'GENERAL'}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                        Stop-gates: {inspectedTrace.verification.stopGatesPassed ? 'OK' : 'FAIL'} · Подтверждено: {inspectedTrace.verification.userApproved ? 'ДА' : 'НЕТ'} · Качество: {Math.round(inspectedTrace.verification.qualityScore * 100)}%
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <div className="inline-flex rounded-md border border-slate-300 dark:border-slate-700 overflow-hidden text-[11px]">
                        <button
                          type="button"
                          onClick={() => setInspectorViewMode('diff')}
                          className={`px-2.5 py-1 font-medium ${inspectorViewMode === 'diff' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300'}`}
                        >
                          ORPO Diff
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectorViewMode('tokenized')}
                          className={`px-2.5 py-1 font-medium ${inspectorViewMode === 'tokenized' ? 'bg-blue-600 text-white' : 'bg-white dark:bg-[#111827] text-slate-600 dark:text-slate-300'}`}
                        >
                          Шаблон {targetTemplate}
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        title={`Удалить трассу ${inspectedTrace.id}`}
                        aria-label={`Удалить трассу ${inspectedTrace.id}`}
                        onClick={() => void handleDeleteTrace(inspectedTrace.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-red-300 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Удалить
                      </button>
                    </div>
                  </div>

                  {inspectorViewMode === 'diff' ? (
                    <div className="space-y-3 text-xs">
                      <div className="p-3 rounded-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-1">
                        <div className="text-[11px] font-mono text-slate-500">Запрос пользователя · System: {inspectedTrace.canonicalSystem.slice(0, 88)}…</div>
                        <div className="text-slate-900 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                          {inspectedTrace.messages[0]?.content}
                        </div>
                      </div>

                      <div className="p-3 rounded-md bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/70 space-y-1">
                        <div className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                          + Chosen (эталон {inspectedTrace.teacherModel})
                        </div>
                        <pre className="font-mono text-[11px] text-emerald-900 dark:text-emerald-200 whitespace-pre-wrap overflow-x-auto">
                          {inspectedTrace.chosen}
                        </pre>
                      </div>

                      {inspectedTrace.rejected ? (
                        <div className="p-3 rounded-md bg-red-50/70 dark:bg-red-950/20 border border-red-200 dark:border-red-900/70 space-y-1">
                          <div className="text-[11px] font-mono font-semibold text-red-700 dark:text-red-400">
                            − Rejected (отклонённый вариант локальной модели)
                          </div>
                          <pre className="font-mono text-[11px] text-red-900 dark:text-red-200 whitespace-pre-wrap overflow-x-auto">
                            {inspectedTrace.rejected}
                          </pre>
                        </div>
                      ) : (
                        <div className="p-2.5 rounded-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                          SFT Golden трасса без negative pair · активные инструменты MCP: {inspectedTrace.activeToolsSchema.join(', ') || 'нет'}.
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="text-[11px] font-mono text-slate-500">
                        Предпросмотр токенизации под целевое семейство <strong className="text-slate-800 dark:text-slate-200">{targetTemplate}</strong>
                      </div>
                      <pre className="p-3 rounded bg-slate-950 text-emerald-300 border border-slate-800 text-[11px] font-mono overflow-x-auto max-h-[380px] whitespace-pre-wrap">
                        {formatTracePreviewForModel(inspectedTrace, targetTemplate).renderedPrompt}
                      </pre>
                    </div>
                  )}
                </>
              ) : (
                <div className="py-16 text-center text-xs text-slate-500">
                  Выберите трассу в списке слева для детального инспектора.
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
