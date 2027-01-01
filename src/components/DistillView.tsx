import React, { useState } from 'react';
import { Download, Layers, PauseCircle, Play, Plus, RefreshCw, ShieldAlert, Sparkles } from 'lucide-react';
import { apiPost, type OmniAppState } from '../api/client';
import { ExplainDisclosure } from './ExplainDisclosure';
import type { PortableDistillPackage, ShadowExamResult, TargetModelFamily } from '../engine/distill_slides_science';

interface Props {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
}

const TARGET_MODELS: Array<{ value: TargetModelFamily; label: string; baseModel: string }> = [
  { value: 'qwen_chatml', label: 'Qwen2.5-Coder / Qwen3 (ChatML)', baseModel: 'Qwen3-Coder-7B-Q4_K_M' },
  { value: 'gemma3', label: 'Gemma 3 (4B / 12B)', baseModel: 'Gemma-3-4B-IT-Q4_K_M' },
  { value: 'llama3_instruct', label: 'Llama 3.2 / 3.3 Instruct', baseModel: 'Llama-3.2-3B-Instruct-Q4_K_M' },
  { value: 'deepseek_coder', label: 'DeepSeek-Coder V2 Lite', baseModel: 'DeepSeek-Coder-6.7B-Q4_K_M' },
];

export const DistillView: React.FC<Props> = ({ state, onRefresh }) => {
  // Trace collector state
  const [teacherModel, setTeacherModel] = useState('claude-opus');
  const [domainTag, setDomainTag] = useState<'rust_core' | 'flutter_ui' | 'mcp_toolcall' | '3d_media' | 'slides' | 'general'>('rust_core');
  const [kind, setKind] = useState<'orpo_correction' | 'sft_golden'>('orpo_correction');
  const [traceScope, setTraceScope] = useState<'STANDARD_CLOUD_ALLOWED' | 'AIRGAPPED_LOCAL_ONLY'>('STANDARD_CLOUD_ALLOWED');
  const [prompt, setPrompt] = useState('Замени небезопасный .unwrap() при чтении конфига (token=sk-testsecret99999).');
  const [chosen, setChosen] = useState('Используй `fs::read_to_string(path).map_err(CoreError::Io)?` без паники и без утечки секретов.');
  const [rejected, setRejected] = useState('fs::read_to_string(path).unwrap()');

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
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      const diskNote = res.diskBundle ? ` Записан реальный архив: ${res.diskBundle.archivePath} (${res.diskBundle.bytes} Б).` : '';
      setNotice(
        `Пакет ${res.pkg.filename} (${res.pkg.recordCount} записей, включая ${res.pkg.replayBufferCount} Replay Buffer 25%) перекомпилирован под шаблон ${res.targetModel}.${diskNote}`,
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
      const modelInfo = TARGET_MODELS.find((m) => m.value === targetTemplate) ?? TARGET_MODELS[0];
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
          baseModel: modelInfo.baseModel,
          template: targetTemplate,
          domain: domainTag,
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
        `Импортировано ${res.harvestedCount} золотых трасс из живых сессий агентов (gitleaks-санитайзер скрыл секретов: ${res.redactedSecrets}).`,
      );
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {notice && (
        <div role="status" className="px-4 py-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-200">
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="px-4 py-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-800 dark:text-red-200">
          {error}
        </div>
      )}

      {/* 1. Model-Swap Re-Compiler & Portable .omnidistill.zst */}
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Переносимое обучение .omnidistill.zst (Model-Swap Re-Compile под любую локальную модель)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Датасет хранится в каноническом формате без привязки к токенизатору: при замене модели перекомпиляция и дообучение в 1 клик.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Целевая локальная модель для перекомпиляции"
              value={targetTemplate}
              onChange={(e) => setTargetTemplate(e.target.value as TargetModelFamily)}
              className="px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              {TARGET_MODELS.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleRecompile(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Перекомпилировать под модель
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleTrainAndExam(false)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Обучить QLoRA + Shadow Exam
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleTrainAndExam(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950 whitespace-nowrap shrink-0"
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
          why="При выходе новой локальной модели накопленный опыт не сгорает, потолок RTX 3060 (5.2 ГБ VRAM) не превышается, а слабый адаптер отклоняется автоматически."
        />

        {/* Compiled preview & Shadow Exam result */}
        {compiledResult && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-mono text-slate-700 dark:text-slate-300">
                Пакет: {compiledResult.pkg.filename} · BLAKE3: {compiledResult.pkg.blake3Manifest.slice(0, 18)}… · SFT: {compiledResult.pkg.sftCount} · ORPO: {compiledResult.pkg.orpoCount} · Replay 25%: {compiledResult.pkg.replayBufferCount}
              </div>
              <button
                type="button"
                onClick={handleDownloadPortable}
                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Экспортировать датасет
              </button>
            </div>
            <pre className="p-3 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs font-mono overflow-x-auto max-h-52 text-slate-800 dark:text-slate-200">
              {compiledResult.compiled[0]?.renderedPrompt}
            </pre>
          </div>
        )}

        {examResult && (
          <div className="p-4 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
            <div>
              <div className="text-slate-500">Shadow Exam Gate</div>
              <div className={`mt-1 text-base font-semibold ${examResult.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                {examResult.passed ? 'СДАН' : 'ОТКЛОНЁН'}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Метрика (до → после)</div>
              <div className="mt-1 font-mono tabular-nums text-base font-semibold text-slate-900 dark:text-slate-100">
                {(examResult.baselineScore * 100).toFixed(1)}% → {(examResult.candidateScore * 100).toFixed(1)}%
              </div>
            </div>
            <div>
              <div className="text-slate-500">Компиляция Rust / MCP</div>
              <div className="mt-1 font-mono tabular-nums text-sm text-slate-800 dark:text-slate-200">
                {examResult.breakdown.rustCompilePassPct}% / {examResult.breakdown.mcpToolAccuracyPct}%
              </div>
            </div>
            <div>
              <div className="text-slate-500">Валидность unified diff</div>
              <div className="mt-1 font-mono tabular-nums text-sm text-slate-800 dark:text-slate-200">
                {examResult.breakdown.unifiedDiffValidityPct}% ({examResult.tasksEvaluated} задач)
              </div>
            </div>
          </div>
        )}

        {sidecarSmoke && (
          <pre className="p-3 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-[11px] font-mono overflow-x-auto text-emerald-700 dark:text-emerald-400">
            {`python3 sidecar/omni-distill-trainer/trainer.py --smoke (${sidecarSmoke.ok ? 'EXIT 0' : 'FAIL'}):\n${JSON.stringify(sidecarSmoke.output ?? sidecarSmoke.error, null, 2)}`}
          </pre>
        )}

        {compileResult && (
          <div className={`p-3 rounded border text-xs font-mono space-y-1.5 ${compileResult.ok ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200' : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'}`}>
            <div className="font-sans font-semibold">
              Компиляция датасета trainer.py ({compileResult.ok ? 'OK' : 'FAIL'}){compileResult.runDirRel ? ` → ${compileResult.runDirRel}` : ''}
            </div>
            {compileResult.manifest ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                <div>Записей скомпилировано: {String(compileResult.manifest.records_compiled ?? 0)}</div>
                <div>
                  Гигиена: dup={String((compileResult.manifest.hygiene as Record<string, unknown> | undefined)?.duplicates_dropped ?? 0)},
                  sec={String((compileResult.manifest.hygiene as Record<string, unknown> | undefined)?.redacted_secrets ?? 0)},
                  airgap={String((compileResult.manifest.hygiene as Record<string, unknown> | undefined)?.airgap_blocked ?? 0)}
                </div>
                <div className="truncate">
                  Zstd: {compileResult.manifest.compiled_zst_file
                    ? `${String(compileResult.manifest.compiled_zst_file)} (${String(compileResult.manifest.compiled_zst_bytes ?? 0)} Б · zstd ${String(compileResult.manifest.zstandard_version ?? '')})`
                    : '—'}
                </div>
                <div className="truncate">
                  Parquet: {compileResult.manifest.compiled_parquet_file
                    ? `${String(compileResult.manifest.compiled_parquet_file)} (pyarrow ${String(compileResult.manifest.pyarrow_version ?? '')})`
                    : '—'}
                </div>
                <div className="truncate">Бэкенд: {String(compileResult.manifest.backend ?? 'cpu_dataset_compile_only')}</div>
                <div className="truncate">
                  SHA256: {String(compileResult.manifest.compiled_sha256 ?? '').slice(0, 24)}…
                </div>
                {loraArtifactInfo && (
                  <>
                    <div className="truncate">
                      Артефакт LoRA: {loraArtifactInfo.diskArtifactPath} ({loraArtifactInfo.diskBytes} Б)
                    </div>
                    {loraArtifactInfo.traceValidation && (
                      <div className="truncate">
                        Проверка трасс: синтаксис {loraArtifactInfo.traceValidation.syntaxCheckedCount}/{loraArtifactInfo.traceValidation.totalGeneral},
                        чистых от секретов {loraArtifactInfo.traceValidation.secretCleanCount}/{loraArtifactInfo.traceValidation.totalGeneral}
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div>{compileResult.error}</div>
            )}
          </div>
        )}
      </section>

      {/* 2. Golden Trace & ORPO Correction Collector + PrivacyGate Leak Test */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Сборщик золотых трасс SFT / ORPO (Tier 2 → Local)
            </h2>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleHarvestLiveSessions()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-emerald-500/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-50 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Импорт из сессий агентов
              </button>
              <button
                type="button"
                onClick={() => handleRecompile(true)}
                className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400 hover:underline whitespace-nowrap"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Тест утечки AIRGAPPED
              </button>
            </div>
          </div>
          <div className="mb-3">
            <ExplainDisclosure
              compact
              title="Как работает сборщик трасс и тест утечки AIRGAPPED?"
              what="Сохраняет пары (запрос, верный ответ Tier 2, ошибка локальной модели) в SFT/ORPO, автоматически маскирует ключи (gitleaks) и блокирует экспорт записей с меткой AIRGAPPED."
              why="Локальные модели учатся только на проверенных решениях без утечки паролей или секретных проектов."
            />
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
                onChange={(e) => setDomainTag(e.target.value as typeof domainTag)}
                className="px-2 py-1.5 text-xs rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
              >
                <option value="rust_core">rust_core</option>
                <option value="flutter_ui">flutter_ui</option>
                <option value="mcp_toolcall">mcp_toolcall</option>
                <option value="3d_media">3d_media</option>
                <option value="slides">slides</option>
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
                rows={2}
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
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700"
            >
              <Plus className="w-3.5 h-3.5" />
              Записать верифицированную трассу
            </button>
          </form>
        </div>

        {/* Hot-Swap LoRA Adapters & Android OTA */}
        <div className="lg:col-span-6 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Доменные LoRA-адаптеры <span className="whitespace-nowrap">(--lora)</span> и Android OTA <span className="whitespace-nowrap">(Q4_K_M)</span>
            </h2>
            <span className="inline-flex items-center gap-1 text-xs text-slate-500 whitespace-nowrap shrink-0">
              <Layers className="w-3.5 h-3.5" />
              {state.loras.length} адаптеров
            </span>
          </div>
          <div className="mb-3">
            <ExplainDisclosure
              compact
              title="Зачем доменные LoRA (--lora) и Android OTA?"
              what="Позволяет мгновенно переключать специализированные адаптеры (rust_core, flutter_ui, mcp_toolcall) в llama.cpp без перезапуска сервера и помечать готовые для доставки на смартфон."
              why="Одна базовая Q4_K_M модель в пределах 5.2 ГБ VRAM получает профильную экспертизу под текущий стек."
            />
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {state.loras.map((lora) => (
              <div key={lora.id} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{lora.filename}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      Exam {(lora.shadowExamScore * 100).toFixed(1)}%
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono tabular-nums text-slate-500">{lora.sizeMb} МБ</span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                    База: {lora.baseModel} · Домен: {lora.domain} · Android OTA: {lora.androidOtaReady ? 'Wi-Fi/iroh готов' : 'только ПК (airgap)'}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={`/api/distill/download-lora?id=${encodeURIComponent(lora.id)}`}
                    download={lora.filename}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .gguf
                  </a>
                  <button
                    type="button"
                    onClick={() => handleActivateLora(lora.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                      lora.active
                        ? 'bg-emerald-600 text-white'
                        : 'border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {lora.active ? 'Активен (--lora)' : 'Подключить'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Canonical Traces Table */}
      <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-900 dark:text-slate-100">
          Канонические записи обучения ({state.distillTraces.length})
        </div>
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-4 font-medium">ID · Тип</th>
              <th className="py-2.5 px-4 font-medium">Учитель · Домен</th>
              <th className="py-2.5 px-4 font-medium">Запрос / Chosen</th>
              <th className="py-2.5 px-4 font-medium text-right">Приватность</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {state.distillTraces.map((tr) => (
              <tr key={tr.id}>
                <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{tr.id}</div>
                  <div className="text-slate-500">{tr.kind}</div>
                </td>
                <td className="py-2.5 px-4 whitespace-nowrap text-slate-600 dark:text-slate-400">
                  {tr.teacherModel} · {tr.domainTag}
                </td>
                <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                  <div className="font-medium">{tr.messages[0]?.content}</div>
                  <div className="mt-0.5 font-mono text-emerald-700 dark:text-emerald-400">→ {tr.chosen}</div>
                </td>
                <td className="py-2.5 px-4 text-right font-mono whitespace-nowrap">
                  <span className={tr.privacyScope === 'AIRGAPPED_LOCAL_ONLY' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500'}>
                    {tr.privacyScope === 'AIRGAPPED_LOCAL_ONLY' ? 'AIRGAPPED' : 'GENERAL'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
};
