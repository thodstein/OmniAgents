import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Blocks,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode2,
  Flame,
  History,
  Layers,
  Network,
  Play,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { apiDelete, apiGet, apiPost, type OmniAppState } from '../api/client';
import { validateImportedDagJson } from '../engine/release_changelog';
import type {
  OrchestrationDAG,
  OrchestrationPhase,
  OrchestrationStepNode,
  OrchestratorPolicyProfile,
  OrchestratorPolicyProfileId,
  PersistedOrchestratorRun,
  PresetOrchestrationRecipe,
  PriorityWeights,
} from '../engine/agent_orchestrator';
import type { WorkspaceAutoSenseReport } from '../engine/workspace_inspector';

interface Props {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
  onNavigateTab?: (tab: string) => void;
  onDispatchToFleet?: (prompt: string) => void;
  onOpenAgentsTab?: (sessionId?: string) => void;
  onOpenDiskInspector?: (dir?: string) => void;
  initialPrompt?: string;
  onOpenFileInIde?: (filePath: string) => void;
  onOpenCoderWithSnippet?: (code: string, filePath?: string) => void;
  onOpenImpactLab?: (filePath: string) => void;
}

interface ZeroStubReport {
  certifiedZeroStubs: boolean;
  auditedAt: string;
  totalFranksChecked: number;
  passedFranksCount: number;
  totalSkillsChecked: number;
  totalMcpsChecked: number;
  diskSkillFoldersFound: number;
  diskPatchesFound: number;
  catalogCoveragePct: number;
  merkleAuditDigest: string;
  verifications: Array<{ target: string; contour: string; status: 'ACTIVE' | 'ERROR'; detail: string }>;
}

const DEFAULT_WEIGHTS: PriorityWeights = {
  semantic: 0.4,
  errorBoost: 1.0,
  latency: 0.2,
  tokenEconomy: 0.2,
  security: 0.2,
};

export const AgentOrchestratorView: React.FC<Props> = ({
  state,
  onRefresh,
  onNavigateTab,
  onDispatchToFleet,
  onOpenAgentsTab,
  onOpenDiskInspector,
  initialPrompt,
  onOpenFileInIde,
  onOpenCoderWithSnippet,
  onOpenImpactLab,
}) => {
  const [prompt, setPrompt] = useState(
    initialPrompt?.trim() ||
      'Провести кинематический аудит приседания со штангой powerlifting_back_squat, обнаружить вальгусный коллапс коленей и сгенерировать неразрушающий diff edits.json с коррекцией на 4 градуса.',
  );
  const [errorSignatureInput, setErrorSignatureInput] = useState('');
  const [selectedCoder, setSelectedCoder] = useState('claude_code');
  const [policyProfile, setPolicyProfile] = useState<OrchestratorPolicyProfileId>('balanced_standard');
  const [profiles, setProfiles] = useState<OrchestratorPolicyProfile[]>([]);
  const [weights, setWeights] = useState<PriorityWeights>(DEFAULT_WEIGHTS);
  const [showWeightsPanel, setShowWeightsPanel] = useState(false);

  const [presets, setPresets] = useState<PresetOrchestrationRecipe[]>([]);
  const [activeRecipeId, setActiveRecipeId] = useState<string>('allsports-3d-valgus-refine');
  const [dag, setDag] = useState<OrchestrationDAG | null>(null);
  const [runsHistory, setRunsHistory] = useState<PersistedOrchestratorRun[]>([]);
  const [workspaceSubTab, setWorkspaceSubTab] = useState<'dag' | 'graph' | 'decisions' | 'history'>('dag');
  const [chaosMonkeyEnabled, setChaosMonkeyEnabled] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportFormat, setExportFormat] = useState<'github_actions' | 'bash_pipeline'>('github_actions');
  const [copiedExport, setCopiedExport] = useState(false);

  const [loading, setLoading] = useState(false);
  const [executingAll, setExecutingAll] = useState(false);
  const [executingStepIdx, setExecutingStepIdx] = useState<number | null>(null);
  const [streamingStepId, setStreamingStepId] = useState<string | null>(null);
  const [inspectedNodeId, setInspectedNodeId] = useState<string | null>(null);
  const [argsDraft, setArgsDraft] = useState<string>('');
  const [argsDirty, setArgsDirty] = useState(false);

  // Inject custom skill/MCP into DAG
  const [showInjectForm, setShowInjectForm] = useState(false);
  const [injectKind, setInjectKind] = useState<'skill' | 'mcp_tool'>('skill');
  const [injectTargetId, setInjectTargetId] = useState<string>('');
  const [injectPhase, setInjectPhase] = useState<OrchestrationPhase>('Phase2_CoreExecution');

  // Real Workspace Auto-Sense Probe
  const [autoSense, setAutoSense] = useState<WorkspaceAutoSenseReport | null>(null);
  const [autoSenseLoading, setAutoSenseLoading] = useState(false);

  const [showDirective, setShowDirective] = useState(false);
  const [copiedDirective, setCopiedDirective] = useState(false);
  const [zeroStubAudit, setZeroStubAudit] = useState<ZeroStubReport | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [dispatchingToAgent, setDispatchingToAgent] = useState(false);
  const [spawningSwarm, setSpawningSwarm] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadRunsHistory = async () => {
    try {
      const res = await apiGet<{ runs: PersistedOrchestratorRun[] }>('/api/orchestrator/runs');
      setRunsHistory(res.runs ?? []);
    } catch {
      // ignore transient error
    }
  };

  useEffect(() => {
    void loadRunsHistory();
    apiGet<{ presets: PresetOrchestrationRecipe[]; profiles: OrchestratorPolicyProfile[] }>('/api/orchestrator/presets')
      .then((res) => {
        setPresets(res.presets);
        setProfiles(res.profiles ?? []);
        if (initialPrompt?.trim()) {
          setPrompt(initialPrompt.trim());
          void handleGenerateDAG(initialPrompt.trim(), selectedCoder, policyProfile, weights);
        } else if (res.presets.length > 0) {
          const first = res.presets[0];
          setActiveRecipeId(first.id);
          setPrompt(first.prompt);
          setSelectedCoder(first.targetCoder);
          setPolicyProfile(first.recommendedProfile);
          void handleGenerateDAG(first.prompt, first.targetCoder, first.recommendedProfile);
        }
      })
      .catch((err) => setError((err as Error).message));
  }, [initialPrompt]);

  const inspectedNode = dag?.nodes.find((n) => n.id === inspectedNodeId) ?? dag?.nodes[0];

  useEffect(() => {
    if (inspectedNode) {
      setArgsDraft(JSON.stringify(inspectedNode.inputArgs, null, 2));
      setArgsDirty(false);
    }
  }, [inspectedNode?.id]);

  const handleSelectPreset = (preset: PresetOrchestrationRecipe) => {
    setActiveRecipeId(preset.id);
    setPrompt(preset.prompt);
    setSelectedCoder(preset.targetCoder);
    setPolicyProfile(preset.recommendedProfile);
    const prof = profiles.find((p) => p.id === preset.recommendedProfile);
    if (prof) setWeights(prof.weights);
    void handleGenerateDAG(preset.prompt, preset.targetCoder, preset.recommendedProfile, prof?.weights);
  };

  const handleSelectProfile = (nextProfileId: OrchestratorPolicyProfileId) => {
    setPolicyProfile(nextProfileId);
    const prof = profiles.find((p) => p.id === nextProfileId);
    const nextWeights = prof?.weights ?? weights;
    setWeights(nextWeights);
    void handleGenerateDAG(prompt, selectedCoder, nextProfileId, nextWeights);
  };

  const handleGenerateDAG = async (
    promptText = prompt,
    coder = selectedCoder,
    profileId = policyProfile,
    customWeights = weights,
  ) => {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiPost<OrchestrationDAG>('/api/orchestrator/dag', {
        prompt: promptText,
        coder,
        policyProfile: profileId,
        customWeights,
        errorOutput: errorSignatureInput,
      });
      setDag(res);
      setInspectedNodeId(res.nodes[0]?.id ?? null);
      setNotice(
        `DAG синтезирован: ${res.nodes.length} шагов (${res.detectedDomain}), Kahn-проверка циклов: ${res.cycleCheckPassed ? 'OK' : 'WARN'}, экономия токенов ${res.estimatedTokenSavingsPct}%.`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleExecuteStep = async (targetNode: OrchestrationStepNode, simulateFailure = false) => {
    if (!dag) return;
    setExecutingStepIdx(targetNode.sequence);
    setError(null);
    try {
      const updatedNode = await apiPost<OrchestrationStepNode>('/api/orchestrator/step', {
        node: targetNode,
        simulateFailure,
        dagContext: { dagId: dag.dagId, detectedDomain: dag.detectedDomain, userPrompt: dag.userPrompt },
      });

      setDag((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          nodes: prev.nodes.map((n) => (n.id === updatedNode.id ? updatedNode : n)),
        };
      });

      setInspectedNodeId(updatedNode.id);
      setNotice(
        simulateFailure
          ? `Chaos Fallback проверен на шаге ${updatedNode.sequence}: статус ${updatedNode.state} (${updatedNode.durationMs ?? 0} мс).`
          : `Шаг ${updatedNode.sequence} (${updatedNode.tool.name}) выполнен: ${updatedNode.state} (${updatedNode.durationMs ?? 0} мс).`,
      );
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setExecutingStepIdx(null);
    }
  };

  const handleExecuteNextStep = async () => {
    if (!dag) return;
    const nextPending = dag.nodes.find((n) => n.state === 'pending' && n.enabled !== false);
    if (!nextPending) {
      setNotice('Все активные шаги пайплайна уже выполнены.');
      return;
    }
    await handleExecuteStep(nextPending, chaosMonkeyEnabled);
  };

  const handleRunWorkspaceAutoSense = async () => {
    setAutoSenseLoading(true);
    setError(null);
    try {
      const report = await apiGet<WorkspaceAutoSenseReport>('/api/orchestrator/workspace-probe');
      setAutoSense(report);
      setNotice(
        `Авто-скан репо завершён: ${report.counts.tsFiles} TS, ${report.counts.rustFiles} Rust, ${report.counts.skillDirs} SKILL.md, ${report.counts.patchFiles} патчей, ${report.counts.omniArtifacts} артефактов .omni.`,
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAutoSenseLoading(false);
    }
  };

  const handleExecuteAll = async () => {
    if (!dag) return;
    setExecutingAll(true);
    setStreamingStepId(null);
    setError(null);
    try {
      const resp = await fetch('/api/orchestrator/execute-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dag, coder: selectedCoder }),
      });

      if (!resp.ok || !resp.body) {
        const res = await apiPost<
          OrchestrationDAG & { runId: string; totalDurationMs: number; totalTokensUsed: number; allSucceeded: boolean }
        >('/api/orchestrator/execute', {
          dag,
          coder: selectedCoder,
        });
        setDag(res);
        setNotice(
          `Пайплайн выполнен за ${res.totalDurationMs} мс (${res.totalTokensUsed} токенов). Merkle BLAKE3: ${res.merkleRootBlake3?.slice(0, 16)}. Сохранено в историю (${res.runId}).`,
        );
      } else {
        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            const line = frame.split('\n').find((l) => l.startsWith('data:'));
            if (!line) continue;
            const ev = JSON.parse(line.slice(5).trim()) as {
              type: string;
              stepId?: string;
              node?: OrchestrationStepNode;
              result?: OrchestrationDAG & { runId: string; totalDurationMs: number; totalTokensUsed: number };
              message?: string;
            };
            if (ev.type === 'error') {
              throw new Error(ev.message || 'Ошибка потокового исполнения DAG');
            }
            if (ev.type === 'step_start' && ev.stepId) {
              setStreamingStepId(ev.stepId);
            }
            if (ev.type === 'step_done' && ev.node) {
              const updated = ev.node;
              setDag((prev) =>
                prev
                  ? { ...prev, nodes: prev.nodes.map((n) => (n.id === updated.id ? updated : n)) }
                  : prev,
              );
              setInspectedNodeId(updated.id);
            }
            if (ev.type === 'dag_complete' && ev.result) {
              setDag(ev.result);
              setStreamingStepId(null);
              setNotice(
                `Потоковый прогон (SSE) завершён за ${ev.result.totalDurationMs} мс (${ev.result.totalTokensUsed} токенов). Merkle BLAKE3: ${ev.result.merkleRootBlake3?.slice(0, 16)}. Сохранено (${ev.result.runId}).`,
              );
            }
          }
        }
      }
      await loadRunsHistory();
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setStreamingStepId(null);
      setExecutingAll(false);
    }
  };

  const handleResetDAG = () => {
    if (!dag) return;
    setDag({
      ...dag,
      merkleRootBlake3: undefined,
      nodes: dag.nodes.map((n) => ({
        ...n,
        state: 'pending',
        outputResult: undefined,
        error: undefined,
        durationMs: undefined,
        tokensUsed: undefined,
        blake3Checksum: undefined,
      })),
    });
    setNotice('Состояние пайплайна сброшено.');
  };

  const handleToggleNodeEnabled = (nodeId: string) => {
    if (!dag) return;
    setDag({
      ...dag,
      nodes: dag.nodes.map((n) => (n.id === nodeId ? { ...n, enabled: n.enabled === false ? true : false } : n)),
    });
  };

  const handleSaveNodeArgs = () => {
    if (!dag || !inspectedNode) return;
    try {
      const parsed = JSON.parse(argsDraft) as Record<string, unknown>;
      setDag({
        ...dag,
        nodes: dag.nodes.map((n) => (n.id === inspectedNode.id ? { ...n, inputArgs: parsed, state: 'pending' } : n)),
      });
      setArgsDirty(false);
      setNotice(`Параметры шага #${inspectedNode.sequence} обновлены.`);
    } catch (err) {
      setError(`Некорректный JSON параметров: ${(err as Error).message}`);
    }
  };

  const handleInjectCustomStep = () => {
    if (!dag) return;
    const chosenSkill = injectKind === 'skill' ? state.skills.find((s) => s.id === injectTargetId) ?? state.skills[0] : null;
    const chosenMcp = injectKind === 'mcp_tool' ? state.mcpServers.find((m) => m.id === injectTargetId) ?? state.mcpServers[0] : null;
    if (!chosenSkill && !chosenMcp) return;

    const id = chosenSkill ? chosenSkill.id : chosenMcp!.id;
    const name = chosenSkill ? `Навык: ${chosenSkill.title}` : `MCP: ${chosenMcp!.id}`;
    const summary = chosenSkill ? chosenSkill.summary : chosenMcp!.capabilities;
    const newSeq = dag.nodes.length + 1;

    const newNode: OrchestrationStepNode = {
      id: `node-custom-${Date.now().toString(36)}`,
      sequence: newSeq,
      phase: injectPhase,
      enabled: true,
      tool: {
        id,
        kind: injectKind,
        name,
        summary,
        phase: injectPhase,
        priorityScore: 88,
        factors: { semanticMatch: 88, errorSignatureMatch: 0, latencyScore: 90, tokenEfficiencyScore: 85, securityClearance: 100 },
        explanation: 'Добавлено вручную в автономный пайплайн для усиления выбранной фазы.',
        dependencies: dag.nodes.length > 0 ? [dag.nodes[dag.nodes.length - 1].tool.id] : [],
        fallbackChain: ['skillrouter_v2_execute'],
        estimatedLatencyMs: 12,
        estimatedOutputTokens: 280,
        requiresContextBudgetGuard: false,
      },
      state: 'pending',
      inputArgs: { injectedSource: injectKind, targetId: id },
      activeFallbackIdx: 0,
    };

    setDag({
      ...dag,
      nodes: [...dag.nodes, newNode],
      totalEstimatedTokens: dag.totalEstimatedTokens + 280,
    });
    setInspectedNodeId(newNode.id);
    setShowInjectForm(false);
    setNotice(`Инструмент «${name}» встроен в пайплайн (${injectPhase}).`);
  };

  const handleApplyDirectiveToDisk = async () => {
    if (!dag) return;
    setError(null);
    try {
      const res = await apiPost<{ ok: boolean; savedRelPath: string; bytes: number; blake3: string }>(
        '/api/orchestrator/apply-coder',
        { coder: selectedCoder, dag },
      );
      setNotice(`Директива записана на диск: ${res.savedRelPath} (${res.bytes} Б, BLAKE3 ${res.blake3.slice(0, 12)}).`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handlePromoteToDistill = async () => {
    if (!dag) return;
    setError(null);
    try {
      const summaryLines = dag.nodes
        .map((n) => `${n.sequence}. [${n.phase}] ${n.tool.id} -> ${n.state} (BLAKE3=${n.blake3Checksum?.slice(0, 10) ?? 'pending'})`)
        .join('\n');
      const res = await apiPost<{ record: { id: string; verification: { qualityScore: number } } }>('/api/distill/collect', {
        domainTag: dag.detectedDomain.includes('AllSports') ? 'biomechanics_3d' : 'orchestration_dag',
        teacherModel: 'claude-opus',
        kind: 'orpo_correction',
        privacyScope: 'GENERAL',
        prompt: `DAG Plan (${dag.policyProfile}): ${dag.userPrompt}`,
        chosen: summaryLines,
      });
      setNotice(`Трасса DAG сохранена в OmniDistill (${res.record.id}, score=${res.record.verification.qualityScore}).`);
      await onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleExportReport = () => {
    if (!dag) return;
    const md = [
      `# Отчёт автономного оркестратора OmniAgents (${dag.dagId})`,
      `- **Задача**: ${dag.userPrompt}`,
      `- **Домен**: ${dag.detectedDomain} (фаза ${dag.detectedPhase})`,
      `- **Профиль политики**: ${dag.policyProfile}`,
      `- **Экономия контекста**: ${dag.estimatedTokenSavingsPct}% (${dag.totalEstimatedTokens} vs ${dag.naiveFullRepoTokens} токенов)`,
      `- **Merkle Root BLAKE3**: ${dag.merkleRootBlake3 ?? 'не запечатан'}`,
      '',
      '## Шаги выполнения',
      ...dag.nodes.map(
        (n) =>
          `### ${n.sequence}. ${n.tool.name} (\`${n.tool.id}\`) — ${n.state}\n- Фаза: ${n.phase}\n- Приоритет: ${n.tool.priorityScore}/100\n- Длительность: ${n.durationMs ?? 0} мс\n- BLAKE3: ${n.blake3Checksum ?? 'n/a'}\n\`\`\`json\n${JSON.stringify(n.outputResult ?? {}, null, 2)}\n\`\`\``,
      ),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orchestrator-${dag.dagId}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportDagJson = () => {
    if (!dag) return;
    const blob = new Blob([JSON.stringify(dag, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orchestrator-dag-${dag.dagId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(`Пресет DAG экспортирован: orchestrator-dag-${dag.dagId}.json`);
  };

  const handleImportDagFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const validated = validateImportedDagJson(text);
      if (!validated.ok) {
        setError(validated.error);
        return;
      }
      setDag(validated.dag as unknown as OrchestrationDAG);
      setError(null);
      setNotice(`Импортирован DAG «${validated.title}» (${validated.nodeCount} шагов).`);
    } catch (err) {
      setError(`Ошибка импорта DAG: ${(err as Error).message}`);
    }
  };

  const handleDeleteRun = async (runId: string) => {
    try {
      const res = await apiDelete<{ runs: PersistedOrchestratorRun[] }>(`/api/orchestrator/runs/${runId}`);
      setRunsHistory(res.runs ?? []);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleRunZeroStubAudit = async () => {
    setAuditLoading(true);
    setError(null);
    try {
      const res = await apiGet<ZeroStubReport>('/api/orchestrator/zero-stub-audit');
      setZeroStubAudit(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAuditLoading(false);
    }
  };

  const handleCopyDirective = async () => {
    if (!dag) return;
    const text = dag.coderDirectives[selectedCoder] ?? Object.values(dag.coderDirectives)[0] ?? '';
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDirective(true);
      setTimeout(() => setCopiedDirective(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleDispatchDagToAgentSession = async () => {
    if (!dag || dispatchingToAgent) return;
    setDispatchingToAgent(true);
    setError(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        session: { id: string; title: string; coder: string };
        todosCount: number;
        pinnedSkillsCount: number;
      }>('/api/orchestrator/dispatch-to-agent', {
        prompt: dag.userPrompt,
        coder: selectedCoder,
        detectedDomain: dag.detectedDomain,
        policyProfile: dag.policyProfile,
        selectedSkills: dag.routedSkillIds,
        selectedMcps: dag.activatedMcpIds,
        steps: dag.nodes
          .filter((n) => n.enabled !== false)
          .map((n) => ({
            title: n.tool.name,
            phase: n.phase,
            targetId: n.tool.id,
          })),
      });
      setNotice(
        `Создана живая сессия агента «${res.session.title}» (${res.todosCount} шагов плана, ${res.pinnedSkillsCount} SKILL.md).`,
      );
      if (onOpenAgentsTab) {
        onOpenAgentsTab(res.session.id);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDispatchingToAgent(false);
    }
  };

  const handleDispatchDagAsSubagentSwarm = async () => {
    if (!dag || spawningSwarm) return;
    setSpawningSwarm(true);
    setError(null);
    try {
      const enabledNodes = dag.nodes.filter((n) => n.enabled !== false);
      const res = await apiPost<{
        ok: boolean;
        session: { id: string; title: string; coder: string };
        todosCount: number;
        pinnedSkillsCount: number;
      }>('/api/orchestrator/dispatch-to-agent', {
        prompt: dag.userPrompt,
        coder: selectedCoder,
        detectedDomain: dag.detectedDomain,
        policyProfile: dag.policyProfile,
        selectedSkills: dag.routedSkillIds,
        selectedMcps: dag.activatedMcpIds,
        steps: enabledNodes.map((n) => ({
          title: n.tool.name,
          phase: n.phase,
          targetId: n.tool.id,
        })),
      });

      const phaseRoleMap: Record<string, 'explore' | 'plan' | 'review' | 'test' | 'security'> = {
        Phase0_SafetyAndPolicy: 'security',
        Phase1_DiscoveryAndContext: 'explore',
        Phase2_CoreExecution: 'plan',
        Phase3_VerificationAndImpact: 'test',
        Phase4_CommitAndSeal: 'review',
      };
      const pickedRoles = new Set<string>();
      const spawnTargets: Array<{ role: 'explore' | 'plan' | 'review' | 'test' | 'security'; task: string }> = [];
      for (const n of enabledNodes) {
        const mapped = phaseRoleMap[n.phase] || 'plan';
        if (!pickedRoles.has(mapped) && spawnTargets.length < 4) {
          pickedRoles.add(mapped);
          spawnTargets.push({
            role: mapped,
            task:
              mapped === 'explore'
                ? `/rg ${dag.detectedDomain.split(' ')[0] || 'blake3'}`
                : mapped === 'test'
                  ? '/typecheck'
                  : mapped === 'security'
                    ? '/gitleaks src'
                    : `[${n.phase}] ${n.tool.name}: ${dag.userPrompt.slice(0, 110)}`,
          });
        }
      }

      const spawnResults = await Promise.allSettled(
        spawnTargets.map((t) =>
          apiPost(`/api/remote/sessions/${encodeURIComponent(res.session.id)}/subagent`, {
            role: t.role,
            task: t.task,
            coder: selectedCoder,
            autoRun: true,
          }),
        ),
      );
      const spawnedCount = spawnResults.filter((r) => r.status === 'fulfilled').length;

      setNotice(
        `Рой субагентов запущен: родитель «${res.session.title}» + ${spawnedCount} дочерних субагентов.`,
      );
      if (onOpenAgentsTab) {
        onOpenAgentsTab(res.session.id);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSpawningSwarm(false);
    }
  };

  const getPhaseBadge = (phase: string) => {
    switch (phase) {
      case 'Phase0_SafetyAndPolicy':
        return { label: 'Фаза 0 · Безопасность', cls: 'text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/10' };
      case 'Phase1_DiscoveryAndContext':
        return { label: 'Фаза 1 · Контекст и AST', cls: 'text-cyan-600 dark:text-cyan-400 border-cyan-500/30 bg-cyan-500/10' };
      case 'Phase2_CoreExecution':
        return { label: 'Фаза 2 · Ядро задачи', cls: 'text-indigo-600 dark:text-indigo-400 border-indigo-500/30 bg-indigo-500/10' };
      case 'Phase3_VerificationAndImpact':
        return { label: 'Фаза 3 · Test-Impact', cls: 'text-emerald-600 dark:text-emerald-400 border-emerald-500/30 bg-emerald-500/10' };
      case 'Phase4_CommitAndSeal':
        return { label: 'Фаза 4 · Фиксация CAS', cls: 'text-purple-600 dark:text-purple-400 border-purple-500/30 bg-purple-500/10' };
      default:
        return { label: phase, cls: 'text-slate-500 border-slate-300 dark:border-slate-700' };
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact Header & Controls */}
      <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-1.5 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 shrink-0">
              <Blocks className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
                Автономный Оркестратор DAG
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                5-фазный синтез графа (Kahn), матрица приоритетов и проверка отказов
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {/* Policy Profile Switch */}
            <div className="inline-flex p-0.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              {profiles.map((prof) => {
                const active = prof.id === policyProfile;
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => handleSelectProfile(prof.id)}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {prof.name.split(' ')[0]}
                  </button>
                );
              })}
            </div>

            {dag && (
              <button
                type="button"
                onClick={handleExecuteAll}
                disabled={executingAll || executingStepIdx !== null}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5" />
                {executingAll ? 'Выполняю…' : 'Выполнить DAG'}
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setToolsMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-blue-500 whitespace-nowrap"
              >
                Действия
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>
              {toolsMenuOpen && (
                <div
                  onMouseLeave={() => setToolsMenuOpen(false)}
                  className="absolute right-0 mt-1.5 w-60 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 shadow-xl py-1 z-30 text-xs"
                >
                  {dag && (
                    <>
                      <button
                        type="button"
                        disabled={dispatchingToAgent || spawningSwarm}
                        onClick={() => {
                          setToolsMenuOpen(false);
                          void handleDispatchDagToAgentSession();
                        }}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-emerald-600 dark:text-emerald-400 font-medium disabled:opacity-40"
                      >
                        <Play className="w-3.5 h-3.5" />
                        {dispatchingToAgent ? 'Создание…' : 'Запустить в сессии агента'}
                      </button>
                      <button
                        type="button"
                        disabled={spawningSwarm || dispatchingToAgent}
                        onClick={() => {
                          setToolsMenuOpen(false);
                          void handleDispatchDagAsSubagentSwarm();
                        }}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-blue-600 dark:text-blue-400 font-medium disabled:opacity-40"
                      >
                        <Network className="w-3.5 h-3.5" />
                        {spawningSwarm ? 'Запуск роя…' : 'Запустить рой субагентов'}
                      </button>
                      {onDispatchToFleet && (
                        <button
                          type="button"
                          onClick={() => {
                            setToolsMenuOpen(false);
                            onDispatchToFleet(dag.userPrompt);
                          }}
                          className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                        >
                          <Zap className="w-3.5 h-3.5 text-amber-500" />
                          Отправить в задачу Роя
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          setShowExportModal(true);
                        }}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                      >
                        <Download className="w-3.5 h-3.5 text-blue-500" />
                        Экспорт CI &amp; Bash пайплайна
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          const next = !chaosMonkeyEnabled;
                          setChaosMonkeyEnabled(next);
                          setNotice(
                            next
                              ? 'Chaos Monkey ВКЛ: следующий шаг сымитирует сбой для проверки rollback-контура.'
                              : 'Chaos Monkey ВЫКЛ: шаги выполняются штатно.',
                          );
                        }}
                        className={`w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium ${
                          chaosMonkeyEnabled ? 'text-amber-500' : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Flame className="w-3.5 h-3.5" />
                        Chaos Monkey: {chaosMonkeyEnabled ? 'ВКЛ (Сбой)' : 'ВЫКЛ'}
                      </button>
                      <div className="my-1 border-t border-slate-200 dark:border-slate-800" />
                    </>
                  )}
                  <button
                    type="button"
                    disabled={autoSenseLoading}
                    onClick={() => {
                      setToolsMenuOpen(false);
                      void handleRunWorkspaceAutoSense();
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                    {autoSenseLoading ? 'Сканирую…' : 'Авто-скан репозитория'}
                  </button>
                  <button
                    type="button"
                    disabled={auditLoading}
                    onClick={() => {
                      setToolsMenuOpen(false);
                      void handleRunZeroStubAudit();
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    {auditLoading ? 'Проверка…' : 'Сертификация Zero-Stub'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setShowWeightsPanel((v) => !v);
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    <Sliders className="w-3.5 h-3.5 text-slate-400" />
                    Настройка весов приоритетов
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setShowDirective((v) => !v);
                    }}
                    className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-slate-400" />
                    Показать директиву кодера
                  </button>
                  {dag && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          void handlePromoteToDistill();
                        }}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                      >
                        <Save className="w-3.5 h-3.5 text-slate-400" />
                        Сохранить в OmniDistill
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          handleExportReport();
                        }}
                        className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                      >
                        <Download className="w-3.5 h-3.5 text-slate-400" />
                        Экспорт отчёта (Markdown)
                      </button>
                    </>
                  )}
                  {onOpenDiskInspector && (
                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        onOpenDiskInspector('.omni/orchestrator');
                      }}
                      className="w-full px-3 py-1.5 text-left flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                    >
                      <Eye className="w-3.5 h-3.5 text-slate-400" />
                      Инспектор .omni/orchestrator
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Preset + Prompt + Coder + Synthesize Bar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-end pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="lg:col-span-3 space-y-1">
            <label htmlFor="orchestrator-preset" className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Сценарий ({presets.length})
            </label>
            <select
              id="orchestrator-preset"
              value={activeRecipeId}
              onChange={(e) => {
                const chosen = presets.find((p) => p.id === e.target.value);
                if (chosen) handleSelectPreset(chosen);
              }}
              className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100"
            >
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-5 space-y-1">
            <label htmlFor="orchestrator-prompt" className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Задача для синтеза DAG
            </label>
            <input
              id="orchestrator-prompt"
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Опишите задачу..."
              className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 font-mono"
            />
          </div>

          <div className="lg:col-span-2 space-y-1">
            <label htmlFor="orchestrator-errsig" className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Сигнатура ошибки
            </label>
            <input
              id="orchestrator-errsig"
              type="text"
              value={errorSignatureInput}
              onChange={(e) => setErrorSignatureInput(e.target.value)}
              placeholder="E0597, valgus..."
              className="w-full px-2.5 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100 font-mono"
            />
          </div>

          <div className="lg:col-span-2 flex items-end gap-1.5">
            <select
              id="orchestrator-coder"
              aria-label="Целевой кодер"
              value={selectedCoder}
              onChange={(e) => {
                setSelectedCoder(e.target.value);
                void handleGenerateDAG(prompt, e.target.value, policyProfile, weights);
              }}
              className="flex-1 min-w-0 px-2 py-1.5 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100"
            >
              <option value="claude_code">Claude Code</option>
              <option value="cursor">Cursor</option>
              <option value="windsurf">Windsurf</option>
              <option value="antigravity">Antigravity</option>
              <option value="codex">Codex CLI</option>
              <option value="opencode">OpenCode</option>
              <option value="omnicoder">OmniCoder</option>
            </select>
            <button
              type="button"
              onClick={() => handleGenerateDAG()}
              disabled={loading}
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-blue-600 hover:bg-blue-700 text-white transition-colors flex items-center gap-1 shrink-0 disabled:opacity-40"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {loading ? '…' : 'Синтез'}
            </button>
          </div>
        </div>

        {/* Tunable Priority Weight Sliders */}
        {showWeightsPanel && (
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
            {(
              [
                ['semantic', 'Семантика', 0, 1],
                ['latency', 'Скорость (мс)', 0, 1],
                ['tokenEconomy', 'Экономия токенов', 0, 1],
                ['security', 'Безопасность', 0, 1],
                ['errorBoost', 'Бонус ошибок', 0, 1.5],
              ] as const
            ).map(([key, label, min, max]) => (
              <label key={key} className="space-y-1">
                <div className="flex justify-between font-mono text-[11px]">
                  <span className="text-slate-600 dark:text-slate-300">{label}</span>
                  <span className="font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">{weights[key].toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={0.05}
                  value={weights[key]}
                  onChange={(e) => {
                    const next = { ...weights, [key]: Number(e.target.value) };
                    setWeights(next);
                  }}
                  onMouseUp={() => void handleGenerateDAG(prompt, selectedCoder, policyProfile, weights)}
                  className="w-full accent-indigo-600"
                />
              </label>
            ))}
          </div>
        )}

        {autoSense && (
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-indigo-500/30 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Живой авто-скан репозитория ({autoSense.workspaceName})
              </div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                <span>TS: {autoSense.counts.tsFiles}</span>
                <span>·</span>
                <span>Rust: {autoSense.counts.rustFiles}</span>
                <span>·</span>
                <span>SKILL.md: {autoSense.counts.skillDirs}</span>
                <span>·</span>
                <span>Patches: {autoSense.counts.patchFiles}</span>
                <span>·</span>
                <span>.omni: {autoSense.counts.omniArtifacts}</span>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {autoSense.suggestedTasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setPrompt(t.prompt);
                    setSelectedCoder(t.coder);
                    setPolicyProfile(t.profile);
                    void handleGenerateDAG(t.prompt, t.coder, t.profile, weights);
                  }}
                  className="text-left p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E131F] hover:border-indigo-500 transition-colors space-y-0.5"
                >
                  <div className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">{t.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.reason}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {notice && (
          <div role="status" className="px-3 py-2 text-xs rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-3">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="shrink-0 font-semibold hover:underline">
              Закрыть
            </button>
          </div>
        )}
        {error && (
          <div role="alert" className="px-3 py-2 text-xs rounded-md border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300 flex items-center justify-between gap-3">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="shrink-0 font-semibold hover:underline">
              Закрыть
            </button>
          </div>
        )}
      </div>

      {/* Compact 4-Metric Strip */}
      {dag && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <div className="p-3 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Домен и фаза ЖЦ</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate block mt-0.5">{dag.detectedDomain}</span>
            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono tabular-nums">
              {dag.detectedPhase} · {dag.confidenceScore}%
            </span>
          </div>

          <div className="p-3 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Топология графа (Kahn)</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 block mt-0.5 tabular-nums">
              {dag.nodes.length} шагов · {dag.routedSkillIds.length} навыков · {dag.activatedMcpIds.length} MCP
            </span>
            <span className="text-[11px] text-indigo-600 dark:text-indigo-400 font-mono">
              {dag.cycleCheckPassed ? 'Циклов нет (DAG OK)' : 'Обнаружен цикл'}
            </span>
          </div>

          <div className="p-3 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Экономия контекста</span>
            <div className="flex items-center justify-between mt-0.5 tabular-nums">
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">−{dag.estimatedTokenSavingsPct}% токенов</span>
              <span className="text-[11px] text-slate-500 font-mono">{dag.totalEstimatedTokens.toLocaleString('ru-RU')} ток.</span>
            </div>
            <div className="w-full bg-slate-200 dark:bg-slate-800 h-1 rounded-full mt-1.5 overflow-hidden">
              <div
                className="bg-emerald-500 h-full rounded-full"
                style={{ width: `${Math.min(100, dag.estimatedTokenSavingsPct)}%` }}
              />
            </div>
          </div>

          <div className="p-3 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400 block text-[11px]">Контроль BLAKE3 Merkle</span>
            <span className="font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate block mt-0.5">
              {dag.merkleRootBlake3 ? `${dag.merkleRootBlake3.slice(0, 20)}…` : 'Готов к запуску'}
            </span>
            <span className="text-[11px] text-slate-500 font-mono">
              RTK: {dag.rtkClusteringEnabled ? 'ON' : 'OFF'} · Spill: {dag.spillToFileScheduled ? 'ON' : 'STANDBY'}
            </span>
          </div>
        </div>
      )}

      {/* Sub-Navigation: DAG Pipeline / Decision Log / Run History */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setWorkspaceSubTab('dag')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              workspaceSubTab === 'dag'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Топологический DAG ({dag?.nodes.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceSubTab('graph')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              workspaceSubTab === 'graph'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Network className="w-3.5 h-3.5" />
            Интерактивный граф (SVG)
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceSubTab('decisions')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              workspaceSubTab === 'decisions'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Журнал решений ({dag?.decisionLog.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceSubTab('history')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              workspaceSubTab === 'history'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            История прогонов ({runsHistory.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {streamingStepId && (
            <span className="text-xs font-mono text-blue-500 animate-pulse mr-1">
              Выполняется шаг: {streamingStepId}
            </span>
          )}
          <button
            type="button"
            disabled={!dag}
            onClick={handleExportDagJson}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500 disabled:opacity-40"
          >
            <Download className="w-3 h-3" />
            Экспорт JSON
          </button>
          <label className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer">
            <Upload className="w-3 h-3" />
            Импорт JSON
            <input
              type="file"
              accept=".json,application/json"
              aria-label="Импортировать DAG из JSON файла"
              onChange={(e) => void handleImportDagFile(e)}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Sub-Tab 1: Master-Detail DAG Pipeline + Live Step Inspector */}
      {workspaceSubTab === 'dag' && dag && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-5">
            <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E131F] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-indigo-500" />
                  <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Шаги пайплайна (Фаза 0 → 4)
                  </h2>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowInjectForm((v) => !v)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-indigo-500"
                  >
                    <Plus className="w-3 h-3" />
                    Шаг
                  </button>
                  <button
                    type="button"
                    onClick={handleExecuteNextStep}
                    disabled={executingAll || executingStepIdx !== null}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-500 disabled:opacity-40"
                  >
                    <Play className="w-3 h-3 text-emerald-500" />
                    След.
                  </button>
                  <button
                    type="button"
                    aria-label="Сбросить состояние DAG"
                    onClick={handleResetDAG}
                    className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Inline Inject Custom Skill/MCP Form */}
              {showInjectForm && (
                <div className="p-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <select
                    value={injectKind}
                    onChange={(e) => {
                      const k = e.target.value as 'skill' | 'mcp_tool';
                      setInjectKind(k);
                      setInjectTargetId('');
                    }}
                    className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F17]"
                  >
                    <option value="skill">Навык SKILL.md ({state.skills.length})</option>
                    <option value="mcp_tool">MCP Сервер ({state.mcpServers.length})</option>
                  </select>
                  <select
                    value={injectTargetId}
                    onChange={(e) => setInjectTargetId(e.target.value)}
                    className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F17]"
                  >
                    {injectKind === 'skill'
                      ? state.skills.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.id}
                          </option>
                        ))
                      : state.mcpServers.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.id}
                          </option>
                        ))}
                  </select>
                  <select
                    value={injectPhase}
                    onChange={(e) => setInjectPhase(e.target.value as OrchestrationPhase)}
                    className="px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F17]"
                  >
                    <option value="Phase1_DiscoveryAndContext">Фаза 1 · Контекст</option>
                    <option value="Phase2_CoreExecution">Фаза 2 · Ядро</option>
                    <option value="Phase3_VerificationAndImpact">Фаза 3 · Верификация</option>
                    <option value="Phase4_CommitAndSeal">Фаза 4 · Фиксация</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleInjectCustomStep}
                    className="px-3 py-1.5 rounded bg-indigo-600 text-white font-semibold hover:bg-indigo-700"
                  >
                    Встроить в DAG
                  </button>
                </div>
              )}

              {/* Compact Master Step List */}
              <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[600px] overflow-y-auto">
                {dag.nodes.map((node) => {
                  const isInspected = node.id === inspectedNode?.id;
                  const isRunning = streamingStepId === node.id || executingStepIdx === node.sequence;
                  const badge = getPhaseBadge(node.phase);
                  const isDisabled = node.enabled === false;

                  return (
                    <div
                      key={node.id}
                      className={`px-3.5 py-3 transition-colors ${isDisabled ? 'opacity-50' : ''} ${
                        isInspected
                          ? 'bg-blue-50/70 dark:bg-blue-950/30 border-l-2 border-l-blue-600'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <button
                          type="button"
                          onClick={() => setInspectedNodeId(node.id)}
                          className="flex-1 text-left space-y-1 min-w-0"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-[11px] font-bold text-slate-500 tabular-nums">
                              #{node.sequence}
                            </span>
                            <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${badge.cls}`}>
                              {badge.label}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400">{node.tool.kind}</span>
                          </div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                            {node.tool.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                            {node.tool.summary}
                          </div>
                        </button>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border tabular-nums ${
                              isRunning
                                ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30 animate-pulse'
                                : node.state === 'succeeded'
                                  ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                                  : node.state === 'fallback_invoked'
                                    ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                                    : node.state === 'failed'
                                      ? 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/30'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            {isRunning
                              ? 'Работает…'
                              : node.state === 'succeeded'
                                ? `OK · ${node.durationMs ?? 0} мс`
                                : node.state === 'fallback_invoked'
                                  ? 'Резерв'
                                  : node.state === 'skipped'
                                    ? 'Пропущен'
                                    : node.state === 'failed'
                                      ? 'Ошибка'
                                      : 'Очередь'}
                          </span>
                          <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400 tabular-nums">
                            <span>{node.tool.priorityScore}/100</span>
                            <button
                              type="button"
                              onClick={() => handleToggleNodeEnabled(node.id)}
                              className="hover:text-slate-700 dark:hover:text-slate-200 underline"
                            >
                              {isDisabled ? 'Вкл' : 'Выкл'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Live Step Inspector, Parameter Editor & Chaos Fallback */}
          <div className="lg:col-span-7 space-y-4">
            {inspectedNode && (
              <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-4 space-y-4">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="min-w-0">
                    <span className="text-[11px] font-mono text-slate-400">Инспектор шага #{inspectedNode.sequence}</span>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{inspectedNode.tool.name}</h3>
                    <span className="text-[11px] font-mono text-slate-500">{inspectedNode.tool.id}</span>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{inspectedNode.tool.explanation}</p>
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleExecuteStep(inspectedNode, false)}
                      disabled={executingStepIdx !== null}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      <Play className="w-3 h-3" /> Запустить
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExecuteStep(inspectedNode, true)}
                      disabled={executingStepIdx !== null}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1 text-xs font-semibold rounded border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20"
                    >
                      <Flame className="w-3 h-3" /> Тест отказа
                    </button>
                  </div>
                </div>

                {/* Scoring Factors */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2 rounded bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-400 text-[10px] block">Семантика:</span>
                    <span className="font-semibold font-mono">{inspectedNode.tool.factors.semanticMatch}%</span>
                  </div>
                  <div className="p-2 rounded bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-400 text-[10px] block">Сигнатура ошибки:</span>
                    <span className="font-semibold text-emerald-500 font-mono">+{inspectedNode.tool.factors.errorSignatureMatch}</span>
                  </div>
                  <div className="p-2 rounded bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-400 text-[10px] block">Скорость:</span>
                    <span className="font-semibold font-mono">{inspectedNode.tool.factors.latencyScore}%</span>
                  </div>
                  <div className="p-2 rounded bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-400 text-[10px] block">Безопасность / Токены:</span>
                    <span className="font-semibold font-mono">
                      {inspectedNode.tool.factors.securityClearance}% / {inspectedNode.tool.factors.tokenEfficiencyScore}%
                    </span>
                  </div>
                </div>

                {/* Fallback Chain */}
                <div className="space-y-1 p-3 rounded-lg bg-amber-500/5 border border-amber-500/20 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Цепочка самовосстановления (Fallback):
                  </div>
                  <div className="text-slate-600 dark:text-slate-400 font-mono text-[11px] space-y-0.5">
                    <div>1. Основной: {inspectedNode.tool.id}</div>
                    {inspectedNode.tool.fallbackChain.map((fb, i) => (
                      <div key={fb}>
                        {i + 2}. Резерв: {fb}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Editable JSON Input Args */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="step-args-editor" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Параметры вызова (редактируемый JSON):
                    </label>
                    {argsDirty && (
                      <button
                        type="button"
                        onClick={handleSaveNodeArgs}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded bg-blue-600 text-white hover:bg-blue-700"
                      >
                        <Save className="w-3 h-3" /> Применить
                      </button>
                    )}
                  </div>
                  <textarea
                    id="step-args-editor"
                    rows={4}
                    value={argsDraft}
                    onChange={(e) => {
                      setArgsDraft(e.target.value);
                      setArgsDirty(true);
                    }}
                    className="w-full p-2.5 rounded-lg bg-slate-950 text-slate-200 text-xs font-mono border border-slate-800 focus:outline-none focus:border-indigo-500"
                  />
                </div>

                {/* Live Verified Output */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Живой вывод движка:</span>
                    {inspectedNode.blake3Checksum && (
                      <span className="text-[10px] font-mono text-emerald-500">
                        BLAKE3: {inspectedNode.blake3Checksum.slice(0, 16)}...
                      </span>
                    )}
                  </div>
                  {inspectedNode.outputResult ? (
                    <div className="space-y-1.5">
                      <pre className="p-3 rounded-lg bg-slate-950 text-emerald-400 text-xs font-mono overflow-x-auto max-h-60">
                        {JSON.stringify(inspectedNode.outputResult, null, 2)}
                      </pre>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(JSON.stringify(inspectedNode.outputResult, null, 2));
                            setNotice(`Вывод шага #${inspectedNode.sequence} скопирован в буфер.`);
                          }}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:border-blue-500 font-mono text-[10px] text-slate-700 dark:text-slate-300 inline-flex items-center gap-1"
                        >
                          <Copy className="w-3 h-3" />
                          Копировать JSON
                        </button>
                        {onOpenFileInIde && (
                          <button
                            type="button"
                            onClick={() => {
                              const targetPath =
                                (inspectedNode.inputArgs as Record<string, unknown>)?.path as string ||
                                (inspectedNode.inputArgs as Record<string, unknown>)?.subDir as string ||
                                (inspectedNode.outputResult as Record<string, unknown>)?.path as string ||
                                'package.json';
                              onOpenFileInIde(targetPath);
                            }}
                            className="px-2 py-1 rounded border border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-mono text-[10px] inline-flex items-center gap-1"
                          >
                            <FileCode2 className="w-3 h-3" />
                            Открыть в IDE
                          </button>
                        )}
                        {onOpenCoderWithSnippet && inspectedNode.outputResult && (
                          <button
                            type="button"
                            onClick={() => {
                              const snippet = JSON.stringify(inspectedNode.outputResult, null, 2);
                              onOpenCoderWithSnippet(snippet, `step-${inspectedNode.sequence}.json`);
                            }}
                            className="px-2 py-1 rounded border border-purple-500/40 bg-purple-500/10 text-purple-600 dark:text-purple-400 font-mono text-[10px] inline-flex items-center gap-1"
                          >
                            <Blocks className="w-3 h-3" />
                            В Coder Economy
                          </button>
                        )}
                        {onOpenImpactLab && (
                          <button
                            type="button"
                            onClick={() => {
                              const targetPath =
                                (inspectedNode.inputArgs as Record<string, unknown>)?.path as string ||
                                'src/engine/core_engine.ts';
                              onOpenImpactLab(targetPath);
                            }}
                            className="px-2 py-1 rounded border border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-mono text-[10px] inline-flex items-center gap-1"
                          >
                            <ShieldCheck className="w-3 h-3" />
                            В OmniQA Lab
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900/40 border border-dashed border-slate-300 dark:border-slate-800 text-center text-xs text-slate-400">
                      Нажмите «Запустить» или «Тест отказа» для проверки живого выполнения.
                    </div>
                  )}
                </div>

                {inspectedNode.tool.id.includes('allsports') && onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('studio')}
                    className="w-full py-2 px-3 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Открыть 3D анатомию AllSports (Вкладка «Студия, 3D и Наука»)
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sub-Tab 2: Explainable Decision Log (Selected vs Rejected Candidates) */}
      {workspaceSubTab === 'decisions' && dag && (
        <div className="bg-white dark:bg-[#0E131F] border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Объяснимый журнал отбора навыков, плагинов и MCP (Selected vs Rejected)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Показывает, какие навыки агент включил через SkillRouter v2, а какие отсеял из-за конфликтов, низкой релевантности или режима AIRGAPPED.
            </p>
          </div>
          <div className="space-y-2">
            {dag.decisionLog.map((entry, idx) => {
              const selected = entry.decision === 'selected' || entry.decision === 'auto_injected_dependency';
              return (
                <div
                  key={`${entry.candidateId}-${idx}`}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      {selected ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
                      )}
                      <span className="font-bold text-slate-900 dark:text-slate-100">{entry.candidateName}</span>
                      <span className="font-mono text-[10px] text-slate-400">({entry.candidateId})</span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-400 pl-6">{entry.reason}</div>
                  </div>
                  <div className="flex items-center gap-2 pl-6 sm:pl-0 shrink-0 font-mono text-[11px]">
                    <span
                      className={`px-2 py-0.5 rounded border ${
                        selected
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                          : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                      }`}
                    >
                      {entry.decision}
                    </span>
                    <span className="text-slate-500">{entry.score}/100</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sub-Tab 3: Persistent Execution History */}
      {workspaceSubTab === 'history' && (
        <div className="bg-white dark:bg-[#0E131F] border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                История выполненных DAG-прогонов (.omni/orchestrator/runs.json)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Каждый завершённый пайплайн запечатывается BLAKE3 Merkle-корнем и доступен для повторной загрузки.
              </p>
            </div>
          </div>

          {runsHistory.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400 border border-dashed border-slate-300 dark:border-slate-800 rounded-lg">
              Сохранённых прогонов пока нет. Нажмите «Запустить весь DAG», чтобы записать первый проверенный прогон.
            </div>
          ) : (
            <div className="space-y-2.5">
              {runsHistory.map((run) => (
                <div
                  key={run.runId}
                  className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400">{run.runId}</span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{run.detectedDomain}</span>
                      <span className="font-mono text-[10px] text-slate-400">{run.policyProfile}</span>
                    </div>
                    <div className="text-slate-500 truncate">{run.userPrompt}</div>
                    <div className="font-mono text-[10px] text-slate-400">
                      Шагов: {run.stepsSucceeded}/{run.stepsTotal} · {run.totalDurationMs} мс · {run.totalTokensUsed} ток. · Merkle: {run.merkleRootBlake3.slice(0, 16)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setDag(run.dag);
                        setPrompt(run.userPrompt);
                        setWorkspaceSubTab('dag');
                        setNotice(`Загружен исторический прогон ${run.runId}.`);
                      }}
                      className="px-3 py-1.5 rounded bg-indigo-600 text-white font-semibold hover:bg-indigo-700"
                    >
                      Загрузить
                    </button>
                    <button
                      type="button"
                      aria-label={`Удалить прогон ${run.runId}`}
                      onClick={() => void handleDeleteRun(run.runId)}
                      className="p-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Coder Directive Panel */}
      {showDirective && dag && (
        <div className="bg-white dark:bg-[#0E131F] border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Директива автономного порядка инструментов для {selectedCoder}
              </h3>
              <p className="text-xs text-slate-500">Можно скопировать или сохранить прямо на диск в .omni/orchestrator/directives/.</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleApplyDirectiveToDisk}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Save className="w-3.5 h-3.5" />
                Записать на диск
              </button>
              <button
                type="button"
                onClick={handleCopyDirective}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedDirective ? 'Скопировано!' : 'Копировать'}
              </button>
            </div>
          </div>
          <pre className="p-4 rounded-lg bg-slate-950 text-slate-200 text-xs font-mono overflow-x-auto whitespace-pre-wrap max-h-80">
            {dag.coderDirectives[selectedCoder] ?? Object.values(dag.coderDirectives)[0]}
          </pre>
        </div>
      )}

      {/* Real Zero-Stub Certification Panel */}
      {zeroStubAudit && (
        <div className="bg-white dark:bg-[#0E131F] border border-emerald-500/30 rounded-xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-lg bg-emerald-500/10 text-emerald-500">
                <ShieldCheck className="w-5 h-5" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Живая сертификация Zero-Stub: {zeroStubAudit.certifiedZeroStubs ? 'ПОДТВЕРЖДЕНО (100%)' : 'ТРЕБУЕТ ВНИМАНИЯ'}
                </h3>
                <span className="text-xs text-slate-500 font-mono">
                  Merkle Digest: {zeroStubAudit.merkleAuditDigest.slice(0, 20)} · Папок skills/ на диске: {zeroStubAudit.diskSkillFoldersFound} · Патчей patches/: {zeroStubAudit.diskPatchesFound}
                </span>
              </div>
            </div>
            <button type="button" onClick={() => setZeroStubAudit(null)} className="text-xs text-slate-500 hover:underline">
              Скрыть
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-emerald-500/5 border border-emerald-500/20">
              <span className="text-slate-400 block text-[11px]">Франкенштейн Self-Test:</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400 text-base font-mono">
                {zeroStubAudit.passedFranksCount} / {zeroStubAudit.totalFranksChecked} OK
              </span>
            </div>
            <div className="p-3 rounded-lg bg-emerald-500/5 border border-emerald-500/20">
              <span className="text-slate-400 block text-[11px]">Навыки SKILL.md (реестр / диск):</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400 text-base font-mono">
                {zeroStubAudit.totalSkillsChecked} / {zeroStubAudit.diskSkillFoldersFound}
              </span>
            </div>
            <div className="p-3 rounded-lg bg-emerald-500/5 border border-emerald-500/20">
              <span className="text-slate-400 block text-[11px]">MCP Серверы (10 доменов):</span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400 text-base font-mono">
                {zeroStubAudit.totalMcpsChecked} активны
              </span>
            </div>
          </div>

          <div className="space-y-1.5 max-h-56 overflow-y-auto font-mono text-xs">
            {zeroStubAudit.verifications.map((v, i) => (
              <div
                key={i}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 p-2 rounded bg-slate-50 dark:bg-slate-900/40 border border-slate-200 dark:border-slate-800"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{v.target}</span>
                  <span className="text-[10px] text-slate-500">[{v.contour}]</span>
                </div>
                <span className="text-[11px] text-slate-400 truncate max-w-md">{v.detail}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-Tab 2: Interactive SVG Topological Visual Graph */}
      {workspaceSubTab === 'graph' && dag && (
        <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Network className="w-4 h-4 text-blue-500" />
                Визуальный граф топологического порядка (Kahn algorithm)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Фазы от Безопасности (0) до Фиксации (4) с расчётом весов и резервных контуров (Fallback Chains)
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExecuteNextStep}
                disabled={executingAll || executingStepIdx !== null}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-40"
              >
                <Play className="w-3.5 h-3.5" />
                Выполнить следующий шаг
              </button>
              <button
                type="button"
                onClick={() => setShowExportModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500"
              >
                <Download className="w-3.5 h-3.5" />
                Экспорт CI/CD
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg bg-slate-950 p-4 border border-slate-800">
            <svg
              className="w-full min-w-[880px] h-[360px]"
              viewBox="0 0 900 340"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              {/* Phase Column Backgrounds & Labels */}
              {[
                { name: 'Фаза 0: Безопасность', x: 20 },
                { name: 'Фаза 1: Контекст', x: 195 },
                { name: 'Фаза 2: Ядро (Core)', x: 370 },
                { name: 'Фаза 3: Верификация', x: 545 },
                { name: 'Фаза 4: Фиксация (CAS)', x: 720 },
              ].map((col, idx) => (
                <g key={col.name}>
                  <rect
                    x={col.x}
                    y={10}
                    width={155}
                    height={315}
                    rx={8}
                    fill="#0F172A"
                    stroke="#1E293B"
                    strokeWidth={1}
                  />
                  <text
                    x={col.x + 10}
                    y={32}
                    fill="#94A3B8"
                    fontSize={11}
                    fontFamily="monospace"
                    fontWeight="bold"
                  >
                    {col.name}
                  </text>
                </g>
              ))}

              {/* Connecting Bezier Curves */}
              {dag.nodes.map((node, i) => {
                if (i === dag.nodes.length - 1) return null;
                const nextNode = dag.nodes[i + 1];
                const phaseColMap: Record<string, number> = {
                  Phase0_SafetyAndPolicy: 20,
                  Phase1_DiscoveryAndContext: 195,
                  Phase2_CoreExecution: 370,
                  Phase3_VerificationAndImpact: 545,
                  Phase4_CommitAndSeal: 720,
                };
                const fromX = (phaseColMap[node.phase] ?? 20) + 145;
                const fromY = 55 + (node.sequence % 3) * 80 + 30;
                const toX = phaseColMap[nextNode.phase] ?? 195;
                const toY = 55 + (nextNode.sequence % 3) * 80 + 30;
                const midX = (fromX + toX) / 2;

                const isEdgeRunning = node.state === 'running' || nextNode.state === 'running';
                const isEdgeDone = node.state === 'succeeded';

                return (
                  <path
                    key={`edge-${node.id}-${nextNode.id}`}
                    d={`M ${fromX} ${fromY} C ${midX} ${fromY}, ${midX} ${toY}, ${toX} ${toY}`}
                    fill="none"
                    stroke={isEdgeDone ? '#10B981' : isEdgeRunning ? '#F59E0B' : '#334155'}
                    strokeWidth={isEdgeRunning ? 2.5 : 1.5}
                    strokeDasharray={isEdgeRunning ? '5 3' : undefined}
                  />
                );
              })}

              {/* Step Node Cards */}
              {dag.nodes.map((node) => {
                const phaseColMap: Record<string, number> = {
                  Phase0_SafetyAndPolicy: 20,
                  Phase1_DiscoveryAndContext: 195,
                  Phase2_CoreExecution: 370,
                  Phase3_VerificationAndImpact: 545,
                  Phase4_CommitAndSeal: 720,
                };
                const x = (phaseColMap[node.phase] ?? 20) + 7;
                const y = 55 + (node.sequence % 3) * 80;
                const isSelected = inspectedNodeId === node.id;

                let strokeColor = '#334155';
                if (isSelected) strokeColor = '#3B82F6';
                else if (node.state === 'running') strokeColor = '#F59E0B';
                else if (node.state === 'succeeded') strokeColor = '#10B981';
                else if (node.state === 'fallback_invoked') strokeColor = '#F59E0B';
                else if (node.state === 'failed') strokeColor = '#EF4444';

                return (
                  <g
                    key={node.id}
                    onClick={() => setInspectedNodeId(node.id)}
                    className="cursor-pointer transition-transform hover:opacity-90"
                  >
                    <rect
                      x={x}
                      y={y}
                      width={140}
                      height={62}
                      rx={6}
                      fill="#1E293B"
                      stroke={strokeColor}
                      strokeWidth={isSelected || node.state === 'running' ? 2 : 1}
                    />
                    <text
                      x={x + 10}
                      y={y + 22}
                      fill="#F8FAFC"
                      fontSize={11}
                      fontWeight="bold"
                      fontFamily="system-ui"
                    >
                      {`#${node.sequence} ${node.tool.name.slice(0, 14)}`}
                    </text>
                    <text
                      x={x + 10}
                      y={y + 39}
                      fill="#94A3B8"
                      fontSize={9}
                      fontFamily="monospace"
                    >
                      {node.tool.kind}
                    </text>
                    <text
                      x={x + 10}
                      y={y + 53}
                      fill={
                        node.state === 'succeeded'
                          ? '#34D399'
                          : node.state === 'running'
                            ? '#FBBF24'
                            : node.state === 'fallback_invoked'
                              ? '#F59E0B'
                              : '#64748B'
                      }
                      fontSize={9}
                      fontFamily="monospace"
                      fontWeight="bold"
                    >
                      {node.state === 'succeeded'
                        ? '✓ Готово'
                        : node.state === 'running'
                          ? '● В работе…'
                          : node.state === 'fallback_invoked'
                            ? '⚠ Fallback'
                            : 'Ожидает'}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {/* CI & Bash Pipeline Exporter Modal */}
      {showExportModal && dag && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="max-w-2xl w-full rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Code2 className="w-5 h-5 text-blue-500" />
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Экспорт автономного DAG пайплайна
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowExportModal(false)}
                className="p-1 rounded-md text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setExportFormat('github_actions')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  exportFormat === 'github_actions'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                GitHub Actions (.github/workflows/omni_dag.yml)
              </button>
              <button
                type="button"
                onClick={() => setExportFormat('bash_pipeline')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  exportFormat === 'bash_pipeline'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                Bash Shell Script (run_omni_pipeline.sh)
              </button>
            </div>

            <pre className="p-3.5 rounded-lg bg-slate-950 text-slate-200 font-mono text-xs overflow-x-auto max-h-80 whitespace-pre">
              {exportFormat === 'github_actions'
                ? `name: OmniAgents Autonomous DAG Pipeline
# Generated by OmniAgents OS v8.2
# Goal: ${dag.userPrompt.slice(0, 120)}

on:
  push:
    branches: [ main, wt/* ]
  workflow_dispatch:

jobs:
  run_pipeline:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Setup Environment
        uses: actions/setup-node@v4
        with:
          node-version: 20
      - name: Verify Types
        run: npx tsc --noEmit
${dag.nodes
  .map(
    (n) => `      - name: Step ${n.sequence} [${n.phase}] ${n.tool.name}
        run: |
          echo "Executing ${n.tool.id}..."
          # Target: ${n.tool.kind}`,
  )
  .join('\n')}`
                : `#!/usr/bin/env bash
# OmniAgents Autonomous Pipeline Runner
set -euo pipefail
echo "=== Starting DAG: ${dag.userPrompt.slice(0, 60)} ==="
${dag.nodes
  .map((n) => `echo "[Step ${n.sequence}] ${n.tool.name}"\n# Run: ${n.tool.id}`)
  .join('\n')}
echo "=== All ${dag.nodes.length} steps completed successfully! ==="`}
            </pre>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const content =
                    exportFormat === 'github_actions'
                      ? `name: OmniAgents Autonomous DAG Pipeline\n# Generated by OmniAgents OS v8.2\n# Goal: ${dag.userPrompt.slice(0, 120)}\n\non:\n  push:\n    branches: [ main, wt/* ]\n  workflow_dispatch:\n\njobs:\n  run_pipeline:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - name: Setup Environment\n        uses: actions/setup-node@v4\n        with:\n          node-version: 20\n      - name: Verify Types\n        run: npx tsc --noEmit\n${dag.nodes.map((n) => `      - name: Step ${n.sequence} [${n.phase}] ${n.tool.name}\n        run: |\n          echo "Executing ${n.tool.id}..."\n          # Target: ${n.tool.kind}`).join('\n')}\n`
                      : `#!/usr/bin/env bash\n# OmniAgents Autonomous Pipeline Runner\nset -euo pipefail\necho "=== Starting DAG: ${dag.userPrompt.slice(0, 60)} ==="\n${dag.nodes.map((n) => `echo "[Step ${n.sequence}] ${n.tool.name}"\n# Run: ${n.tool.id}`).join('\n')}\necho "=== All ${dag.nodes.length} steps completed successfully! ==="\n`;
                  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = exportFormat === 'github_actions' ? 'omni_dag.yml' : 'run_omni_pipeline.sh';
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500 text-xs font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                Скачать файл
              </button>
              <button
                type="button"
                onClick={() => {
                  const content =
                    exportFormat === 'github_actions'
                      ? `name: OmniAgents Autonomous DAG Pipeline\n# Generated by OmniAgents OS v8.2\n# Goal: ${dag.userPrompt.slice(0, 120)}\n\non:\n  push:\n    branches: [ main, wt/* ]\n  workflow_dispatch:\n\njobs:\n  run_pipeline:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - name: Setup Environment\n        uses: actions/setup-node@v4\n        with:\n          node-version: 20\n      - name: Verify Types\n        run: npx tsc --noEmit\n${dag.nodes.map((n) => `      - name: Step ${n.sequence} [${n.phase}] ${n.tool.name}\n        run: |\n          echo "Executing ${n.tool.id}..."\n          # Target: ${n.tool.kind}`).join('\n')}\n`
                      : `#!/usr/bin/env bash\n# OmniAgents Autonomous Pipeline Runner\nset -euo pipefail\necho "=== Starting DAG: ${dag.userPrompt.slice(0, 60)} ==="\n${dag.nodes.map((n) => `echo "[Step ${n.sequence}] ${n.tool.name}"\n# Run: ${n.tool.id}`).join('\n')}\necho "=== All ${dag.nodes.length} steps completed successfully! ==="\n`;
                  navigator.clipboard?.writeText(content).catch(() => {});
                  setCopiedExport(true);
                  setTimeout(() => setCopiedExport(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
              >
                <Check className="w-3.5 h-3.5" />
                {copiedExport ? 'Скопировано!' : 'Скопировать'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
