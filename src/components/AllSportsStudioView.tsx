import React, { useEffect, useState } from 'react';
import { apiGet, apiPost } from '../api/client';
import {
  Activity,
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  Cpu,
  Download,
  Dumbbell,
  ExternalLink,
  Flame,
  GitBranch,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Users,
  Wand2,
  Workflow,
} from 'lucide-react';
import {
  ALL_SPORTS_25_MUSCLES,
  ALL_SPORTS_MOTIONS_CATALOG,
  auditMotionBiomechanics,
  type BodyGender,
  type BoocaStudioEditsFile,
  generateBoocaEditsDiff,
  type MotionRecord,
  type MotionRefinementEdit,
  type MuscleGroupMeta,
  type ViewportRenderMode,
} from '../engine/allsports_biomechanics';
import { AllSportsAnatomyViewer } from './AllSportsAnatomyViewer';
import { ExplainDisclosure } from './ExplainDisclosure';

interface Props {
  onLinkToResearch?: (topic: string) => void;
  onDispatchWorkerTask?: (title: string, prompt: string) => void;
  onPlanInOrchestrator?: (prompt: string) => void;
}

export const AllSportsStudioView: React.FC<Props> = ({
  onLinkToResearch,
  onDispatchWorkerTask,
  onPlanInOrchestrator,
}) => {
  const [selectedMotionId, setSelectedMotionId] = useState<string>('powerlifting_back_squat');
  const [gender, setGender] = useState<BodyGender>('male');
  const [renderMode, setRenderMode] = useState<ViewportRenderMode>('muscles');
  const [selectedMuscle, setSelectedMuscle] = useState<MuscleGroupMeta | null>(null);

  // AI Refinement Inputs
  const [depthOffsetCm, setDepthOffsetCm] = useState<number>(0);
  const [kneeValgusCorrection, setKneeValgusCorrection] = useState<number>(0);
  const [torsoAngleOffset, setTorsoAngleOffset] = useState<number>(0);
  const [customEdits, setCustomEdits] = useState<MotionRefinementEdit[]>([]);
  const [generatedEditsFile, setGeneratedEditsFile] = useState<BoocaStudioEditsFile | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [savingRefine, setSavingRefine] = useState(false);

  const currentMotion =
    ALL_SPORTS_MOTIONS_CATALOG.find((m) => m.id === selectedMotionId) ?? ALL_SPORTS_MOTIONS_CATALOG[0];

  const auditResult = auditMotionBiomechanics(currentMotion, customEdits);

  useEffect(() => {
    let cancelled = false;
    apiGet<{ exists: boolean; data: BoocaStudioEditsFile | null }>(`/api/allsports/edits/${currentMotion.id}`)
      .then((res) => {
        if (cancelled) return;
        if (res.exists && res.data && Array.isArray(res.data.edits) && res.data.edits.length > 0) {
          setCustomEdits(res.data.edits);
          setGeneratedEditsFile(res.data);
          setSavedPath(`.omni/studio/my/${currentMotion.id}/edits.json`);
          const depth = res.data.edits.find((e) => e.parameter === 'kneeDepthCm');
          const valgus = res.data.edits.find((e) => e.parameter === 'kneeValgusCorrectionDeg');
          const torso = res.data.edits.find((e) => e.parameter === 'torsoAngleDeg');
          setDepthOffsetCm(depth ? Number(depth.newValue) : 0);
          setKneeValgusCorrection(valgus ? Number(valgus.newValue) : 0);
          setTorsoAngleOffset(torso ? Number(torso.newValue) : 0);
        } else {
          setSavedPath(null);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentMotion.id]);

  const persistEditsToDisk = async (edits: MotionRefinementEdit[], prefixMsg: string) => {
    setSavingRefine(true);
    try {
      const res = await apiPost<{ ok: boolean; diff: BoocaStudioEditsFile; savedPath: string }>('/api/allsports/refine', {
        motionId: currentMotion.id,
        edits,
      });
      setGeneratedEditsFile(res.diff);
      setSavedPath(res.savedPath);
      setAiNotice(`${prefixMsg} Сохранено на диск: ${res.savedPath} (оценка ${res.diff.resultingAuditScore}/100).`);
    } catch {
      const fallback = generateBoocaEditsDiff(currentMotion, edits);
      setGeneratedEditsFile(fallback);
      setAiNotice(`${prefixMsg} Оценка обновлена локально: ${fallback.resultingAuditScore}/100.`);
    } finally {
      setSavingRefine(false);
    }
  };

  const handleApplyRefinement = () => {
    const edits: MotionRefinementEdit[] = [];
    if (depthOffsetCm !== 0) {
      edits.push({
        parameter: 'kneeDepthCm',
        originalValue: 0,
        newValue: depthOffsetCm,
        rationale: depthOffsetCm > 0 ? 'Углубление седа на 5 см для полной активации ягодичных' : 'Ограничение глубины для защиты коленей',
      });
    }
    if (kneeValgusCorrection !== 0) {
      edits.push({
        parameter: 'kneeValgusCorrectionDeg',
        originalValue: 0,
        newValue: kneeValgusCorrection,
        rationale: kneeValgusCorrection > 0 ? 'Разведение коленей наружу (+4°) для устранения завала коленей (valgus snap)' : 'Экспериментальная вариация стойки',
      });
    }
    if (torsoAngleOffset !== 0) {
      edits.push({
        parameter: 'torsoAngleDeg',
        originalValue: 0,
        newValue: torsoAngleOffset,
        rationale: 'Коррекция наклона корпуса для снижения сдвиговой перегрузки поясницы L4-S1',
      });
    }
    setCustomEdits(edits);
    void persistEditsToDisk(edits, 'ИИ-коррекция применена.');
  };

  const handleResetRefinements = () => {
    setDepthOffsetCm(0);
    setKneeValgusCorrection(0);
    setTorsoAngleOffset(0);
    setCustomEdits([]);
    setGeneratedEditsFile(null);
    setSavedPath(null);
    setAiNotice(null);
  };

  const handleAutoFixValgus = () => {
    setKneeValgusCorrection(4);
    setDepthOffsetCm(2);
    setTorsoAngleOffset(-4);
    const autoEdits: MotionRefinementEdit[] = [
      {
        parameter: 'kneeValgusCorrectionDeg',
        originalValue: 0,
        newValue: 4,
        rationale: 'Авто-исправление: устранение динамического вальгуса коленей через усиление тяги gluteus medius',
      },
      {
        parameter: 'torsoAngleDeg',
        originalValue: 0,
        newValue: -4,
        rationale: 'Удержание груди и широчайших для вертикализации корпуса на 4°',
      },
    ];
    setCustomEdits(autoEdits);
    void persistEditsToDisk(autoEdits, 'ИИ исправил ошибку «Knee Valgus Snap».');
  };

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="p-4 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Dumbbell className="w-5 h-5 text-emerald-500" />
              3D Биомеханика и кинематика AllSports
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
              Интерактивная 3D-модель 25 парных мышечных групп, кинематика суставов, алгоритмы MuJoCo и автономный рефайнер движений с экспортом <span className="font-mono text-emerald-600 dark:text-emerald-400">edits.json</span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            <span>Дисциплин <strong className="text-emerald-600 dark:text-emerald-400">1,678</strong></span>
            <span aria-hidden="true">·</span>
            <span>Движений <strong className="text-sky-600 dark:text-sky-400">1,928</strong></span>
            <span aria-hidden="true">·</span>
            <span>Исследований <strong className="text-amber-600 dark:text-amber-400">90</strong></span>
            <button
              type="button"
              onClick={() => {
                const csvContent = [
                  'Movement,Joint,AngleDeg,CorrectionDeg,RiskLevel,Score',
                  `"${currentMotion.motionRu}","Knee Valgus",${kneeValgusCorrection},${kneeValgusCorrection > 0 ? `+${kneeValgusCorrection}` : '0'},"${auditResult.score >= 85 ? 'Low' : 'High'}",${auditResult.score}`,
                  `"${currentMotion.motionRu}","Torso Angle",${torsoAngleOffset},${torsoAngleOffset !== 0 ? torsoAngleOffset : 0},"${Math.abs(torsoAngleOffset) > 10 ? 'Moderate' : 'Low'}",${auditResult.score}`,
                ].join('\n');
                const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `biomechanics_${currentMotion.id}.csv`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-emerald-500"
            >
              <Download className="w-3.5 h-3.5 text-emerald-500" />
              Экспорт CSV биомеханики
            </button>
          </div>
        </div>

        <ExplainDisclosure
          compact
          title="Как работает 3D-модель AllSports и навык refine-motion?"
          what="Объединяет в реальном времени 3D-манекен WebGL/Three.js с 25 анатомическими группами мышц, рассчитывает динамическую тепловую карту нагрузок (0-100%) на основе алгоритмов МуДжоКо и проверяет риски травм суставов."
          why="Позволяет агентам и исследователям мгновенно находить биомеханические ошибки (например, срыв коленей внутрь или сгибание поясницы) и параметрически корректировать технику с экспортом диффов."
        />
      </div>

      {/* Control Selector Bar */}
      <div className="p-4 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          {/* Movement Dropdown */}
          <div className="md:col-span-5 space-y-1">
            <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-indigo-500" />
              Выберите спортивное движение:
            </label>
            <select
              aria-label="Выбор спортивного движения"
              value={selectedMotionId}
              onChange={(e) => {
                setSelectedMotionId(e.target.value);
                handleResetRefinements();
              }}
              className="w-full px-3 py-2 text-xs font-medium rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:ring-2 focus:ring-emerald-500"
            >
              {ALL_SPORTS_MOTIONS_CATALOG.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.sportRu} — {m.motionRu} {m.isStudyBacked ? '★ (Исследование)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Gender Switcher */}
          <div className="md:col-span-3 space-y-1">
            <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-sky-500" />
              Анатомический манекен:
            </label>
            <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setGender('male')}
                className={`flex-1 py-1 text-xs font-medium rounded-md transition-all ${
                  gender === 'male'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm font-semibold'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Мужской (178 см)
              </button>
              <button
                type="button"
                onClick={() => setGender('female')}
                className={`flex-1 py-1 text-xs font-medium rounded-md transition-all ${
                  gender === 'female'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm font-semibold'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Женский (165 см)
              </button>
            </div>
          </div>

          {/* Viewport Render Mode */}
          <div className="md:col-span-4 space-y-1">
            <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-emerald-500" />
              Режим визуализации 3D:
            </label>
            <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              {(
                [
                  { id: 'muscles', label: 'Мышцы (Heatmap)' },
                  { id: 'skeleton', label: 'Скелет' },
                  { id: 'skin', label: 'Форма' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setRenderMode(mode.id)}
                  className={`flex-1 py-1 text-[11px] font-medium rounded-md transition-all ${
                    renderMode === mode.id
                      ? 'bg-emerald-600 text-white font-semibold shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 3D Anatomy Viewport Mount */}
      <AllSportsAnatomyViewer
        motion={currentMotion}
        gender={gender}
        renderMode={renderMode}
        onSelectMuscle={(meta) => setSelectedMuscle(meta)}
        selectedMuscleId={selectedMuscle?.id}
      />

      {/* Dual Column: Biomechanical Safety Audit & AI Refinement Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Biomechanical Safety Audit (7 cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-emerald-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Биомеханический аудит и кинематический профиль
                </h3>
              </div>
              <div
                className={`px-3 py-1 rounded-md text-xs font-mono font-bold flex items-center gap-1.5 ${
                  auditResult.score >= 85
                    ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                    : auditResult.score >= 65
                    ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800'
                    : 'bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300 border border-red-300 dark:border-red-800'
                }`}
              >
                <span>Индекс безопасности: {auditResult.score}/100</span>
              </div>
            </div>

            {/* Risk Flags */}
            {auditResult.riskFlags.length > 0 ? (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Обнаруженные факторы риска и отклонения техники:
                </div>
                {auditResult.riskFlags.map((risk, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-lg border text-xs space-y-1 ${
                      risk.severity === 'critical'
                        ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-900 dark:text-red-200'
                        : risk.severity === 'warning'
                        ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
                        : 'bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-900 text-sky-900 dark:text-sky-200'
                    }`}
                  >
                    <div className="flex items-center justify-between font-semibold">
                      <span className="flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {risk.joint}: {risk.issueRu}
                      </span>
                      <span className="font-mono text-[11px] opacity-80">
                        {risk.severity}
                      </span>
                    </div>
                    <p className="text-[11px] leading-relaxed opacity-90">{risk.detail}</p>
                    <div className="text-[11px] font-medium pt-1 text-emerald-700 dark:text-emerald-300">
                      Рекомендация: {risk.recommendedCorrection}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Все суставные углы и мышечные нагрузки находятся в пределах физиологической нормы.</span>
              </div>
            )}

            {/* Peak Muscle Loads */}
            <div className="space-y-2 pt-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-orange-500" />
                Топ-6 мышц по пиковой нагрузке в движении:
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {auditResult.peakLoads.map((peak) => (
                  <div
                    key={peak.muscleId}
                    className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-xs space-y-1"
                  >
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate" title={peak.nameRu}>
                      {peak.nameRu}
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-slate-500">Нагрузка:</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">{peak.maxPercent}%</span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">{peak.atPhase}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Peer-Reviewed Study Backing Card */}
            {currentMotion.isStudyBacked && currentMotion.citation && (
              <div className="p-3.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 text-xs space-y-2">
                <div className="flex items-center justify-between text-indigo-900 dark:text-indigo-200 font-semibold">
                  <span className="flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    Подтверждено рецензируемым исследованием (90 верифицированных движений)
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-indigo-700 dark:text-indigo-300">
                    N={currentMotion.citation.sampleSize} · {currentMotion.citation.measurementTech}
                  </span>
                </div>
                <div className="text-[11px] text-slate-700 dark:text-slate-300">
                  <span className="font-bold">{currentMotion.citation.authors} ({currentMotion.citation.year})</span>. «{currentMotion.citation.title}». <i>{currentMotion.citation.journal}</i>.
                </div>
                <div className="p-2 rounded bg-white/80 dark:bg-slate-900/80 text-[11px] text-slate-600 dark:text-slate-400 border border-indigo-100 dark:border-indigo-900">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">Ключевой вывод биомеханики: </span>
                  {currentMotion.citation.keyFinding}
                </div>
                {auditResult.studyComparison && (
                  <div className="flex items-center justify-between text-[11px] font-mono text-emerald-700 dark:text-emerald-300 pt-1">
                    <span>Совпадение MyoFullBody с sEMG:</span>
                    <span className="font-bold">{auditResult.studyComparison.emgAgreementPct}%</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: AI Refiner & Booca Studio Diff Generator (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-5 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Wand2 className="w-4 h-4 text-indigo-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  ИИ-рефайнер техники (навык refine-motion)
                </h3>
              </div>
              <button
                type="button"
                onClick={handleAutoFixValgus}
                className="px-2.5 py-1 rounded bg-indigo-600 text-white text-[11px] font-semibold hover:bg-indigo-500 flex items-center gap-1 shadow-sm"
              >
                <Sparkles className="w-3 h-3" />
                Авто-исправление
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Модифицируйте параметры движения с помощью ИИ. Все изменения регистрируются как неразрушающий дифф в формате <span className="font-mono text-indigo-600 dark:text-indigo-400">edits.json</span>.
            </p>

            {/* Sliders */}
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <div className="flex justify-between font-mono">
                  <span className="text-slate-700 dark:text-slate-300">Глубина коленей (kneeDepthCm):</span>
                  <span className="font-bold text-indigo-600 dark:text-indigo-400">{depthOffsetCm > 0 ? `+${depthOffsetCm}` : depthOffsetCm} см</span>
                </div>
                <input
                  aria-label="Коррекция глубины коленей"
                  type="range"
                  min="-12"
                  max="12"
                  step="1"
                  value={depthOffsetCm}
                  onChange={(e) => setDepthOffsetCm(Number(e.target.value))}
                  className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between font-mono">
                  <span className="text-slate-700 dark:text-slate-300">Разведение коленей (valgus correction):</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">{kneeValgusCorrection > 0 ? `+${kneeValgusCorrection}°` : `${kneeValgusCorrection}°`}</span>
                </div>
                <input
                  aria-label="Коррекция разведения коленей"
                  type="range"
                  min="-6"
                  max="8"
                  step="1"
                  value={kneeValgusCorrection}
                  onChange={(e) => setKneeValgusCorrection(Number(e.target.value))}
                  className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-emerald-600"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between font-mono">
                  <span className="text-slate-700 dark:text-slate-300">Наклон корпуса (torsoAngleDeg):</span>
                  <span className="font-bold text-sky-600 dark:text-sky-400">{torsoAngleOffset > 0 ? `+${torsoAngleOffset}°` : `${torsoAngleOffset}°`}</span>
                </div>
                <input
                  aria-label="Коррекция наклона корпуса"
                  type="range"
                  min="-10"
                  max="10"
                  step="1"
                  value={torsoAngleOffset}
                  onChange={(e) => setTorsoAngleOffset(Number(e.target.value))}
                  className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-sky-600"
                />
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={savingRefine}
                  onClick={handleApplyRefinement}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  {savingRefine ? 'Сохранение…' : 'Применить ИИ-дифф'}
                </button>
                <button
                  type="button"
                  onClick={handleResetRefinements}
                  className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Сбросить правки"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
              {savedPath && (
                <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 truncate">
                  Диск: {savedPath}
                </div>
              )}
            </div>

            {aiNotice && (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>{aiNotice}</span>
              </div>
            )}

            {/* Generated Booca edits.json View */}
            {generatedEditsFile && (
              <div className="space-y-2 pt-2">
                <div className="flex items-center justify-between text-xs font-mono text-slate-700 dark:text-slate-300">
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">Booca Studio edits.json:</span>
                  <span className="text-[10px] text-slate-400">BLAKE3: {generatedEditsFile.fingerprintBlake3.slice(0, 10)}…</span>
                </div>
                <pre className="p-3 rounded-lg bg-slate-950 text-emerald-400 font-mono text-[10px] overflow-x-auto max-h-48 border border-slate-800">
                  {JSON.stringify(generatedEditsFile, null, 2)}
                </pre>
              </div>
            )}

            {/* 1-Click Ecosystem Bridges */}
            <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Мосты экосистемы OmniAgents
              </div>
              <div className="flex flex-col gap-2">
                {onLinkToResearch && (
                  <button
                    type="button"
                    onClick={() => onLinkToResearch(`Biomechanics and EMG activation in ${currentMotion.motionName}`)}
                    className="w-full py-2 px-3 rounded-lg border border-indigo-300 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/20 text-indigo-700 dark:text-indigo-300 text-left hover:bg-indigo-100 dark:hover:bg-indigo-900/40 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <BookOpen className="w-3.5 h-3.5 text-indigo-500" />
                      <span>Исследовать в OpenResearch Frankenstein</span>
                    </span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}

                {onPlanInOrchestrator && (
                  <button
                    type="button"
                    onClick={() =>
                      onPlanInOrchestrator(
                        `Провести кинематический аудит и сгенерировать edits.json для движения ${currentMotion.motionName} (${currentMotion.id}) с проверкой вальгуса`,
                      )
                    }
                    className="w-full py-2 px-3 rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20 text-blue-700 dark:text-blue-300 text-left hover:bg-blue-100 dark:hover:bg-blue-900/40 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <Workflow className="w-3.5 h-3.5 text-blue-500" />
                      <span>Синтезировать DAG в Авто-Оркестраторе</span>
                    </span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}

                {onDispatchWorkerTask && (
                  <button
                    type="button"
                    onClick={() =>
                      onDispatchWorkerTask(
                        `Biomechanics Audit: ${currentMotion.motionRu}`,
                        `Run complete inverse dynamics audit for ${currentMotion.motionName} with MyoFullBody-MuJoCo and check joint torque thresholds.`,
                      )
                    }
                    className="w-full py-2 px-3 rounded-lg border border-sky-300 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/20 text-sky-700 dark:text-sky-300 text-left hover:bg-sky-100 dark:hover:bg-sky-900/40 flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <Cpu className="w-3.5 h-3.5 text-sky-500" />
                      <span>Поставить задачу автономному воркеру флота</span>
                    </span>
                    <Play className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
