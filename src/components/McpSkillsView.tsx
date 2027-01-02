import React, { useEffect, useState } from 'react';
import { Activity, CheckCircle2, Copy, Download, FileCode2, FolderInput, FolderSearch, Import, Play, Plus, Save, Search, Send, ShieldCheck, Workflow, XCircle } from 'lucide-react';
import { apiGet, apiPost, apiPut, type DiscoveredAssetItem, type OmniAppState } from '../api/client';
import { ExplainDisclosure } from './ExplainDisclosure';
import { ExternalMcpHubCard } from './ExternalMcpHubCard';
import { YouTubeResearchWorkbench } from './YouTubeResearchWorkbench';
import type { SkillDiskFileBundle, SkillSaveResult } from '../engine/workspace_inspector';

interface Props {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
  onPlanInOrchestrator?: (prompt: string) => void;
  onOpenAgentsTab?: (sessionId?: string) => void;
}

interface PluginItem {
  id: string;
  name: string;
  kind: string;
  summary: string;
  commandHint: string;
}

interface CoderOption {
  id: string;
  name: string;
  connectionMode: string;
}

interface DirectInjectResponse {
  targetMode: 'project' | 'coder';
  targetCoder: string;
  outputBaseRel: string;
  selectionSummary: {
    skillsCount: number;
    mcpServersCount: number;
    pluginsCount: number;
    mcpStdioToolsExposed: string[];
  };
  files: Array<{ relPath: string; content: string; bytes: number; blake3: string; purpose: string }>;
  acceptanceChecks: Array<{ rule: string; passed: boolean; detail: string }>;
  accepted: boolean;
  applyCommand: string;
  warnings: string[];
  writtenPaths: string[];
  workspaceAppliedPaths: string[];
  modelFilesWritten?: Array<{ relPath: string; bytes: number; blake3: string }>;
  stdioProbe: {
    ok: boolean;
    elapsedMs: number;
    serverInfo?: Record<string, unknown>;
    toolsCount: number;
    toolNames: string[];
    error?: string;
  };
}

interface DiscoverAssetsResponse {
  scannedRoot: string;
  scannedSources: string[];
  assets: DiscoveredAssetItem[];
}

interface ImportAssetsResponse {
  ok: boolean;
  importedSummary: {
    skills: number;
    mcps: number;
    commands: number;
    models: number;
    writtenFiles: string[];
  };
  totalSkills: number;
  totalMcps: number;
}

export const McpSkillsView: React.FC<Props> = ({
  state,
  onRefresh,
  onPlanInOrchestrator,
  onOpenAgentsTab,
}) => {
  const [workspaceTab, setWorkspaceTab] = useState<'catalog' | 'inject' | 'rpc' | 'youtube'>('catalog');
  const [subTab, setSubTab] = useState<'mcp' | 'skills'>('mcp');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDomain, setSelectedDomain] = useState<number>(0);
  const [inspectedMcpId, setInspectedMcpId] = useState<string>(() => state.mcpServers[0]?.id ?? '');
  const [selectedMcpTool, setSelectedMcpTool] = useState<string>(() => state.mcpServers[0]?.tools[0] ?? '');
  const [inspectedSkillId, setInspectedSkillId] = useState<string>(() => state.skills[0]?.id ?? '');
  const [skillRightMode, setSkillRightMode] = useState<'editor' | 'create' | 'import'>('editor');
  const [invokeOutput, setInvokeOutput] = useState<string | null>(null);
  const [invokeError, setInvokeError] = useState<string | null>(null);
  const [lastInvokedTool, setLastInvokedTool] = useState<{ serverId: string; toolName: string; blake3: string } | null>(null);

  // Direct Injection (All or Selected Skills + MCP + Plugins -> Project or Coder)
  const [plugins, setPlugins] = useState<PluginItem[]>([]);
  const [coderOptions, setCoderOptions] = useState<CoderOption[]>([]);
  const [selectionMode, setSelectionMode] = useState<'all' | 'selected'>('all');
  const [targetMode, setTargetMode] = useState<'project' | 'coder'>('coder');
  const [targetCoder, setTargetCoder] = useState<string>('claude_code');
  const [projectSubdir, setProjectSubdir] = useState<string>('omni-workspace');
  const [applyToWorkspace, setApplyToWorkspace] = useState<boolean>(false);
  const [includeCustomModels, setIncludeCustomModels] = useState<boolean>(true);

  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>(() =>
    state.skills.slice(0, 5).map((s) => s.id),
  );
  const [selectedMcpIds, setSelectedMcpIds] = useState<string[]>(() =>
    state.mcpServers.slice(0, 6).map((m) => m.id),
  );
  const [selectedPluginIds, setSelectedPluginIds] = useState<string[]>([
    'omni-frankenstein',
    'dcg-pretool-hook',
    'secret-redact-hook',
  ]);

  const [injectBusy, setInjectBusy] = useState(false);
  const [injectErr, setInjectErr] = useState<string | null>(null);
  const [injectResult, setInjectResult] = useState<DirectInjectResponse | null>(null);
  const [previewFileRel, setPreviewFileRel] = useState<string>('');

  // Project & Coder Discovery / Import
  const [scanSubdir, setScanSubdir] = useState<string>('.');
  const [discoverBusy, setDiscoverBusy] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [discoverErr, setDiscoverErr] = useState<string | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [discoverResult, setDiscoverResult] = useState<DiscoverAssetsResponse | null>(null);
  const [discoverFilter, setDiscoverFilter] = useState<'all' | 'skill' | 'mcp' | 'command' | 'model'>('all');
  const [selectedDiscoveredIds, setSelectedDiscoveredIds] = useState<string[]>([]);

  // Agent Knowledge Write (omni-knowledge-write-mcp)
  const [newSkillId, setNewSkillId] = useState('');
  const [newSkillTitle, setNewSkillTitle] = useState('');

  // Remote GitHub / HTTPS or Offline Markdown SKILL.md Importer
  const [urlImportMode, setUrlImportMode] = useState<'url' | 'markdown'>('url');
  const [importSkillUrl, setImportSkillUrl] = useState('');
  const [importSkillSlug, setImportSkillSlug] = useState('');
  const [importSkillMd, setImportSkillMd] = useState('');
  const [urlImportBusy, setUrlImportBusy] = useState(false);
  const [urlImportErr, setUrlImportErr] = useState<string | null>(null);
  const [urlImportOk, setUrlImportOk] = useState<string | null>(null);
  const [newSkillKeywords, setNewSkillKeywords] = useState('');
  const [newSkillBody, setNewSkillBody] = useState('');
  const [skillNotice, setSkillNotice] = useState<string | null>(null);

  // Live 22-Tool JSON-RPC 2.0 Executor
  const [rpcTools, setRpcTools] = useState<Array<{ name: string; description: string; inputSchema?: Record<string, unknown> }>>([]);
  const [selectedRpcTool, setSelectedRpcTool] = useState<string>('omni_rg_search');
  const [rpcArgsJson, setRpcArgsJson] = useState<string>('{\n  "query": "executeRealWorkerPipeline",\n  "subDir": "src/engine"\n}');
  const [rpcLatencyMs, setRpcLatencyMs] = useState<number | null>(null);

  // Live 12-Tool MCP Benchmark Matrix
  const [benchBusy, setBenchBusy] = useState(false);
  const [benchReport, setBenchReport] = useState<{
    ranAt: string;
    totalTools: number;
    passed: number;
    totalDurationMs: number;
    avgLatencyMs: number;
    merkleBlake3: string;
    results: Array<{ tool: string; category: string; ok: boolean; latencyMs: number; payloadBytes: number; blake3: string; preview: string; error?: string }>;
  } | null>(null);

  // Live SKILL.md Disk Inspector & Editor
  const [editingSkill, setEditingSkill] = useState<SkillDiskFileBundle | null>(null);
  const [editSkillMd, setEditSkillMd] = useState('');
  const [editCompactMd, setEditCompactMd] = useState('');
  const [editBusy, setEditBusy] = useState(false);
  const [editSaveNotice, setEditSaveNotice] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const handleRunMcpBenchmark = async () => {
    setBenchBusy(true);
    setInvokeError(null);
    try {
      const res = await apiPost<NonNullable<typeof benchReport>>('/api/mcp/benchmark', {});
      setBenchReport(res);
    } catch (err) {
      setInvokeError((err as Error).message);
    } finally {
      setBenchBusy(false);
    }
  };

  const handleOpenSkillEditor = async (skillId: string) => {
    setInspectedSkillId(skillId);
    setSkillRightMode('editor');
    setEditBusy(true);
    setEditError(null);
    setEditSaveNotice(null);
    try {
      const bundle = await apiGet<SkillDiskFileBundle>(`/api/skills/${encodeURIComponent(skillId)}/files`);
      setEditingSkill(bundle);
      setEditSkillMd(bundle.skillMdContent);
      setEditCompactMd(bundle.compactMdContent);
    } catch (err) {
      setEditError((err as Error).message);
    } finally {
      setEditBusy(false);
    }
  };

  useEffect(() => {
    if (workspaceTab === 'catalog' && subTab === 'skills' && inspectedSkillId && editingSkill?.skillId !== inspectedSkillId) {
      void handleOpenSkillEditor(inspectedSkillId);
    }
  }, [workspaceTab, subTab, inspectedSkillId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaveSkillEditor = async () => {
    if (!editingSkill) return;
    setEditBusy(true);
    setEditError(null);
    setEditSaveNotice(null);
    try {
      const saved = await apiPut<SkillSaveResult>(`/api/skills/${encodeURIComponent(editingSkill.skillId)}/files`, {
        skillMdContent: editSkillMd,
        compactMdContent: editCompactMd,
      });
      const refreshed = await apiGet<SkillDiskFileBundle>(`/api/skills/${encodeURIComponent(editingSkill.skillId)}/files`);
      setEditingSkill(refreshed);
      setEditSaveNotice(
        `Сохранено на диск (${saved.writtenPaths.join(', ')}). BLAKE3: ${saved.blake3.slice(0, 14)}…${saved.backupPath ? ` · Бэкап: ${saved.backupPath}` : ''}`,
      );
      await onRefresh();
    } catch (err) {
      setEditError((err as Error).message);
    } finally {
      setEditBusy(false);
    }
  };

  const DEFAULT_RPC_ARGS: Record<string, Record<string, unknown>> = {
    omni_discover_tools: { query: 'rust', limit: 6 },
    omni_ast_skeleton: { source: 'pub fn verify(x: i32) -> bool {\n  let y = x + 1;\n  y > 0\n}' },
    omni_docs_search: { query: 'blake3' },
    omni_dcg_evaluate: { command: 'rm -rf /' },
    omni_verify_doi: { identifier: '10.1038/s41586-021-03819-2' },
    omni_search_free: { query: 'rust blake3', profile: 'code_verify' },
    omni_archive_list: {},
    omni_knowledge_write_skill: { id: 'demo-check', title: 'Demo Skill Check' },
    omni_distill_status: {},
    omni_ffmpeg_probe: { inputFile: 'scrcpy_android_crash.mp4', codec: 'h264_nvenc' },
    omni_frankenstein_run: { subcommand: 'self-test' },
    omni_openresearch: { topic: 'Rust BLAKE3 CAS rollback architecture', mode: 'deep_academic_code', depth: 2 },
    omni_allsports_motion_query: { sportOrMotion: 'squat', gender: 'male' },
    omni_allsports_motion_refine: { motionId: 'powerlifting_back_squat', kneeDepthCm: 5, kneeValgusCorrectionDeg: 4, torsoAngleDeg: -4 },
    omni_allsports_biomechanics_audit: { motionId: 'powerlifting_back_squat' },
    omni_allsports_study_compare: { motionId: 'powerlifting_back_squat' },
    omni_d2_render: { source: 'UI -> API -> Frankenstein' },
    omni_ast_grep: { pattern: 'pub fn $NAME($$$) -> $RET { $$$ }' },
    omni_typst_compile: { source: '= OmniAgents v8.1\nTypst live compile test.' },
    omni_secret_redact: { text: `token=${['sk', 'ant', 'demo1234567890abcdef'].join('-')}` },
    omni_rg_search: { query: 'executeRealWorkerPipeline', subDir: 'src/engine' },
    omni_fd_find: { pattern: 'native_toolkit', ext: 'ts' },
    omni_bat_read: { path: 'package.json', startLine: 1, endLine: 25 },
    omni_delta_diff: { oldText: 'v1\nstable', newText: 'v2\nupgraded' },
    omni_gitleaks_scan: { subDir: 'src' },
    omni_jq_query: { expression: '.models | length' },
    omni_3d_inspect: { preset: 'servo_arm' },
    omni_workspace_edit: { path: 'package.json', oldText: '"name":', newText: '"name": /* dry-run preview */', dryRun: true },
    omni_workspace_write: { path: '.omni/notes/check.md', content: '# Live MCP write check\n', overwrite: true },
    omni_git_status: {},
    omni_git_diff: {},
    omni_git_log: {},
    omni_typecheck: {},
    omni_run_tests: { testPath: 'src/engine/omni_engines.test.ts' },
    omni_skill_route: { intent: 'безопасный аудит Rust и TypeScript' },
    omni_skill_read: { skillId: 'rust-systems-strict' },
    omni_exec_guarded: { command: 'node -v' },
    omni_route_select: { combo: 'omniroute/auto', strategy: 'auto' },
    omni_route_status: {},
    omni_route_frankenstein: { combo: 'omniroute/auto', strategy: 'balanced', promptText: 'Анализ маршрутов с 429 failover' },
  };

  useEffect(() => {
    apiGet<{ plugins: PluginItem[]; coders: CoderOption[] }>('/api/direct/plugins')
      .then((res) => {
        setPlugins(res.plugins);
        setCoderOptions(res.coders);
      })
      .catch(() => {});

    apiPost<{ result?: { tools?: Array<{ name: string; description: string; inputSchema?: Record<string, unknown> }> } }>('/api/mcp/rpc', {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
    })
      .then((res) => {
        const list = res.result?.tools ?? [];
        if (list.length > 0) setRpcTools(list);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (workspaceTab !== 'rpc' || rpcTools.length > 0) return;
    apiPost<{ result?: { tools?: Array<{ name: string; description: string; inputSchema?: Record<string, unknown> }> } }>('/api/mcp/rpc', {
      jsonrpc: '2.0',
      id: Date.now(),
      method: 'tools/list',
    })
      .then((res) => {
        const list = res.result?.tools ?? [];
        if (list.length > 0) setRpcTools(list);
      })
      .catch(() => {});
  }, [workspaceTab, rpcTools.length]);

  const openInRpcPlayground = (serverId: string, toolName: string) => {
    const available = rpcTools.length > 0 ? rpcTools.map((t) => t.name) : Object.keys(DEFAULT_RPC_ARGS);
    const exact = available.find((n) => n === toolName);
    const token = toolName.replace(/^omni_/, '').split('_')[0];
    const matched =
      exact ??
      available.find((n) => n.includes(token)) ??
      (serverId.includes('search') ? 'omni_search_free' : serverId.includes('ast') ? 'omni_ast_skeleton' : 'omni_discover_tools');
    setSelectedRpcTool(matched);
    const preset = DEFAULT_RPC_ARGS[matched] ?? { query: serverId, tool: toolName };
    setRpcArgsJson(JSON.stringify(preset, null, 2));
    setWorkspaceTab('rpc');
  };

  const domains = Array.from(
    new Map(state.mcpServers.map((s) => [s.domainId, s.domainName])).entries(),
  ).sort((a, b) => a[0] - b[0]);

  const filteredMcp = state.mcpServers.filter((s) => {
    if (selectedDomain > 0 && s.domainId !== selectedDomain) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      s.id.toLowerCase().includes(q) ||
      s.capabilities.toLowerCase().includes(q) ||
      s.domainName.toLowerCase().includes(q) ||
      s.tools.some((t) => t.toLowerCase().includes(q))
    );
  });

  const filteredSkills = state.skills.filter((sk) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      sk.id.toLowerCase().includes(q) ||
      sk.title.toLowerCase().includes(q) ||
      sk.category.toLowerCase().includes(q) ||
      sk.keywords.some((k) => k.toLowerCase().includes(q))
    );
  });

  const toggleId = (list: string[], id: string, setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setSelectionMode('selected');
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleDirectInject = async () => {
    setInjectBusy(true);
    setInjectErr(null);
    try {
      const res = await apiPost<DirectInjectResponse>('/api/direct/inject', {
        targetMode,
        targetCoder,
        projectSubdir,
        selectionMode,
        selectedSkillIds,
        selectedMcpIds,
        selectedPluginIds,
        applyToWorkspace,
        includeCustomModels,
      });
      setInjectResult(res);
      if (res.files.length > 0) {
        setPreviewFileRel(res.files[0].relPath);
      }
    } catch (err) {
      setInjectErr((err as Error).message);
    } finally {
      setInjectBusy(false);
    }
  };

  const handleDiscoverAssets = async () => {
    setDiscoverBusy(true);
    setDiscoverErr(null);
    setImportNotice(null);
    try {
      const res = await apiPost<DiscoverAssetsResponse>('/api/direct/discover', {
        subdir: scanSubdir || '.',
      });
      setDiscoverResult(res);
      const unregistered = res.assets.filter((a) => !a.alreadyRegistered).map((a) => a.id);
      setSelectedDiscoveredIds(unregistered.length > 0 ? unregistered.slice(0, 20) : res.assets.slice(0, 10).map((a) => a.id));
    } catch (err) {
      setDiscoverErr((err as Error).message);
    } finally {
      setDiscoverBusy(false);
    }
  };

  const handleImportDiscovered = async () => {
    if (!discoverResult) return;
    const chosen = discoverResult.assets.filter((a) => selectedDiscoveredIds.includes(a.id));
    if (chosen.length === 0) {
      setDiscoverErr('Отметьте хотя бы один найденный инструмент, навык, команду или модель');
      return;
    }
    setImportBusy(true);
    setDiscoverErr(null);
    setImportNotice(null);
    try {
      const res = await apiPost<ImportAssetsResponse>('/api/direct/import', {
        items: chosen,
      });
      const sum = res.importedSummary;
      setImportNotice(
        `Импорт завершён: +${sum.skills} навыков, +${sum.mcps} MCP, +${sum.commands} slash-команд, +${sum.models} моделей (всего ${res.totalSkills} навыков · ${res.totalMcps} MCP).`,
      );
      await onRefresh();
      const refreshed = await apiPost<DiscoverAssetsResponse>('/api/direct/discover', {
        subdir: scanSubdir || '.',
      });
      setDiscoverResult(refreshed);
    } catch (err) {
      setDiscoverErr((err as Error).message);
    } finally {
      setImportBusy(false);
    }
  };

  const filteredDiscoveredAssets = (discoverResult?.assets ?? []).filter(
    (a) => discoverFilter === 'all' || a.kind === discoverFilter,
  );

  const handleDownloadInjectedBundle = () => {
    if (!injectResult) return;
    const blob = new Blob([JSON.stringify(injectResult, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omni-directed-${injectResult.targetMode === 'project' ? projectSubdir : injectResult.targetCoder}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportInventory = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      mcpCount: state.mcpServers.length,
      skillsCount: state.skills.length,
      pluginsCount: plugins.length,
      mcpServers: state.mcpServers,
      skills: state.skills,
      plugins,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omni-mcp-skills-inventory-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleInvokeMcp = async (serverId: string, toolName: string) => {
    setInvokeError(null);
    setInvokeOutput(null);
    setLastInvokedTool(null);
    try {
      const res = await apiPost<{ result: { server: string; tool: string; output: string; blake3: string } }>('/api/mcp/invoke', {
        serverId,
        toolName,
        args: { dryRun: true, caller: 'OmniAgents-OS-Console' },
      });
      setLastInvokedTool({ serverId: res.result.server, toolName: res.result.tool, blake3: res.result.blake3 });
      setInvokeOutput(`[JSON-RPC 2.0 OK] ${res.result.server}::${res.result.tool}\nBLAKE3: ${res.result.blake3.slice(0, 24)}…\n${res.result.output}`);
    } catch (err) {
      setInvokeError((err as Error).message);
    }
  };

  const handleRpcTest = async (method: 'initialize' | 'tools/list' | 'tools/call', toolName?: string, args?: Record<string, unknown>) => {
    setInvokeError(null);
    setInvokeOutput(null);
    setRpcLatencyMs(null);
    const t0 = performance.now();
    try {
      let parsedArgs = args;
      if (method === 'tools/call' && !parsedArgs) {
        try {
          parsedArgs = rpcArgsJson.trim() ? (JSON.parse(rpcArgsJson) as Record<string, unknown>) : {};
        } catch (parseErr) {
          throw new Error(`Некорректный JSON аргументов: ${(parseErr as Error).message}`);
        }
      }
      const payload =
        method === 'tools/call'
          ? { jsonrpc: '2.0', id: Date.now(), method, params: { name: toolName || selectedRpcTool, arguments: parsedArgs ?? {} } }
          : { jsonrpc: '2.0', id: Date.now(), method };
      const res = await apiPost<Record<string, unknown>>('/api/mcp/rpc', payload);
      setRpcLatencyMs(Math.round(performance.now() - t0));
      setInvokeOutput(`[POST /api/mcp/rpc · ${method}${toolName || method === 'tools/call' ? ` (${toolName || selectedRpcTool})` : ''}]\n${JSON.stringify(res, null, 2).slice(0, 3200)}`);
    } catch (err) {
      setInvokeError((err as Error).message);
    }
  };

  const handleAddAgentSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    setSkillNotice(null);
    setInvokeError(null);
    try {
      const res = await apiPost<{ skill: { id: string }; writtenPath?: string; totalSkills: number }>('/api/knowledge/add-skill', {
        id: newSkillId,
        title: newSkillTitle,
        keywords: newSkillKeywords,
        compactBody: newSkillBody,
      });
      setNewSkillId('');
      setNewSkillTitle('');
      setNewSkillKeywords('');
      setNewSkillBody('');
      setSkillNotice(
        `Навык "${res.skill.id}" прошёл Shadow Eval и записан на диск${res.writtenPath ? ` (${res.writtenPath})` : ''} (всего ${res.totalSkills}).`,
      );
      await onRefresh();
    } catch (err) {
      setInvokeError((err as Error).message);
    }
  };

  const handleImportRemoteSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    setUrlImportBusy(true);
    setUrlImportErr(null);
    setUrlImportOk(null);
    try {
      const payload =
        urlImportMode === 'url'
          ? { url: importSkillUrl.trim(), skillId: importSkillSlug.trim() || undefined }
          : { rawMarkdown: importSkillMd, skillId: importSkillSlug.trim() || undefined };
      const res = await apiPost<{
        ok: boolean;
        skill: { id: string; title: string };
        dirRel: string;
        bytes: number;
        blake3: string;
        redactedSecrets: number;
        updatedExisting: boolean;
        totalSkills: number;
      }>('/api/skills/import-url', payload);
      setUrlImportOk(
        `${res.updatedExisting ? 'Обновлён' : 'Импортирован'} навык «${res.skill.id}» в ${res.dirRel} (${res.bytes} Б · очищено секретов: ${res.redactedSecrets} · BLAKE3 ${res.blake3.slice(0, 10)}).`,
      );
      setImportSkillUrl('');
      setImportSkillSlug('');
      setImportSkillMd('');
      await onRefresh();
    } catch (err) {
      setUrlImportErr((err as Error).message);
    } finally {
      setUrlImportBusy(false);
    }
  };

  const previewFileObj = injectResult?.files.find((f) => f.relPath === previewFileRel) ?? injectResult?.files[0] ?? null;

  const inspectedMcp =
    filteredMcp.find((s) => s.id === inspectedMcpId) ??
    state.mcpServers.find((s) => s.id === inspectedMcpId) ??
    filteredMcp[0] ??
    state.mcpServers[0] ??
    null;

  return (
    <div className="space-y-4">
      {/* Compact Workspace Tab Bar + Inline Counts */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Разделы MCP и Навыки">
          {[
            { id: 'catalog' as const, label: `Каталог (${state.mcpServers.length} MCP · ${state.skills.length} SKILL.md)` },
            { id: 'youtube' as const, label: 'YouTube Lab (TubeLabHQ)' },
            { id: 'inject' as const, label: 'Направление в кодеры & Импорт' },
            { id: 'rpc' as const, label: `JSON-RPC 2.0 (${rpcTools.length || Object.keys(DEFAULT_RPC_ARGS).length}) & Бенчмарк` },
          ].map((tab) => {
            const active = workspaceTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setWorkspaceTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-mono tabular-nums text-slate-500 px-2">
          <span>Плагинов: {plugins.length || 7}</span>
          <span>·</span>
          <span>Выбрано: {selectionMode === 'all' ? 'весь арсенал' : `${selectedMcpIds.length} MCP · ${selectedSkillIds.length} SKILL`}</span>
          <button
            type="button"
            onClick={handleExportInventory}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 font-sans text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            title="Скачать реестр MCP-серверов, навыков и плагинов в JSON"
          >
            <Download className="w-3 h-3" />
            Экспорт JSON
          </button>
        </div>
      </div>

      {/* YouTube Research Lab (TubeLabHQ) Offline Workbench */}
      {workspaceTab === 'youtube' && (
        <YouTubeResearchWorkbench
          onSendToAgent={
            onOpenAgentsTab
              ? (prompt) => {
                  if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(prompt);
                  onOpenAgentsTab();
                }
              : undefined
          }
          onPlanInOrchestrator={onPlanInOrchestrator}
        />
      )}

      {/* Direct Capability Injection Panel */}
      {workspaceTab === 'inject' && (<>
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FolderInput className="w-4 h-4 text-blue-600 shrink-0" />
              Прямое направление навыков, плагинов и MCP в проект или кодер (с проверкой приёмки)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Передавайте весь арсенал или отмеченные чекбоксами элементы в нативном формате выбранного кодера или универсальным комплектом в проект
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDirectInject}
              disabled={injectBusy}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              {injectBusy ? 'Направление и проверка...' : 'Направить и проверить приёмку'}
            </button>
          </div>
        </div>

        <ExplainDisclosure
          compact
          title="Что это и зачем: прямое направление и формат приёмки"
          what="Собирает единый пакет из выбранных SKILL.md, MCP-серверов и плагинов-движков и записывает его на диск в .omni/directed/ (и при галочке — сразу в корень проекта)."
          why="Чтобы Claude Code, Codex, Antigravity, Gemini CLI, OpenCode и Cursor сразу увидели и приняли инструменты без ручного переписывания JSON/TOML/YAML и ошибок парсинга."
          how="Вместо несуществующих .exe прописывает рабочий bridge `node scripts/omni-mcp-stdio.mjs`, транслирует TOML для Codex, чистит схемы для Gemini и проверяет все файлы автотестом приёмки."
        />

        {/* Controls Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-5 p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              1. Что направляем
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectionMode('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                  selectionMode === 'all'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white dark:bg-[#111827] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                Весь арсенал ({state.skills.length} SKILL · {state.mcpServers.length} MCP · {plugins.length || 7} плагинов)
              </button>
              <button
                type="button"
                onClick={() => setSelectionMode('selected')}
                className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                  selectionMode === 'selected'
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white dark:bg-[#111827] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                Только выбранные ({selectedSkillIds.length} SKILL · {selectedMcpIds.length} MCP · {selectedPluginIds.length} плагинов)
              </button>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Отмечайте нужные серверы и навыки чекбоксами в таблицах ниже и плагины справа — режим переключится на «Только выбранные» автоматически.
            </div>
          </div>

          <div className="lg:col-span-7 p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              2. Куда направляем (Проект или Конкретный кодер)
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setTargetMode('coder')}
                className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                  targetMode === 'coder'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                    : 'bg-white dark:bg-[#111827] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                В конкретный кодер
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('project')}
                className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                  targetMode === 'project'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                    : 'bg-white dark:bg-[#111827] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                В проект (универсальный drop-in для всех 9 кодеров)
              </button>
            </div>

            {targetMode === 'coder' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <select
                  aria-label="Целевой кодер для прямого направления"
                  value={targetCoder}
                  onChange={(e) => setTargetCoder(e.target.value)}
                  className="px-3 py-1.5 text-xs rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {(coderOptions.length > 0
                    ? coderOptions
                    : [
                        { id: 'claude_code', name: 'Claude Code' },
                        { id: 'openai_codex', name: 'OpenAI Codex CLI' },
                        { id: 'google_antigravity', name: 'Google Antigravity' },
                        { id: 'gemini_cli', name: 'Gemini CLI' },
                        { id: 'opencode', name: 'OpenCode' },
                        { id: 'cursor_windsurf', name: 'Cursor / Windsurf' },
                        { id: 'omnicoder', name: 'OmniCoder (Local Rust)' },
                        { id: 'google_ai_studio', name: 'Google AI Studio' },
                        { id: 'local_omnimodels', name: 'Local OmniModels' },
                      ]
                  ).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={applyToWorkspace}
                    onChange={(e) => setApplyToWorkspace(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700"
                  />
                  Записать конфиги сразу в корень этого проекта
                </label>
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={includeCustomModels}
                    onChange={(e) => setIncludeCustomModels(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700"
                  />
                  Включить кастомные LLM модели и провайдеры для этого кодера (Sync + Models)
                </label>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  aria-label="Имя целевого проекта"
                  type="text"
                  value={projectSubdir}
                  onChange={(e) => setProjectSubdir(e.target.value)}
                  placeholder="Имя папки проекта (например my-app)"
                  className="px-3 py-1.5 text-xs font-mono rounded bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                />
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={applyToWorkspace}
                    onChange={(e) => setApplyToWorkspace(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700"
                  />
                  Развернуть также в корень текущего репозитория
                </label>
              </div>
            )}
          </div>
        </div>

        {/* Plugins / Frankenstein Selector */}
        {plugins.length > 0 && (
          <div className="p-3.5 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                3. Плагины, хуки безопасности и Франкенштейн-инструменты ({selectionMode === 'all' ? `${plugins.length}/${plugins.length}` : `${selectedPluginIds.length}/${plugins.length}`})
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMode('selected');
                    setSelectedPluginIds(plugins.map((p) => p.id));
                  }}
                  className="text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Все плагины
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMode('selected');
                    setSelectedPluginIds([]);
                  }}
                  className="text-slate-500 hover:underline"
                >
                  Снять
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2 text-xs">
              {plugins.map((pl) => {
                const checked = selectionMode === 'all' || selectedPluginIds.includes(pl.id);
                return (
                  <label
                    key={pl.id}
                    className={`flex items-start gap-2 p-2 rounded border cursor-pointer ${
                      checked
                        ? 'border-blue-500/50 bg-blue-50/40 dark:bg-blue-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleId(selectedPluginIds, pl.id, setSelectedPluginIds)}
                      className="mt-0.5 rounded border-slate-300 dark:border-slate-700"
                    />
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">{pl.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">{pl.summary}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {injectErr && (
          <div role="alert" className="p-3 rounded bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
            {injectErr}
          </div>
        )}

        {/* Acceptance Verification + Live Stdio Probe + File Preview */}
        {injectResult && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span
                  className={`inline-flex items-center gap-1.5 font-semibold ${
                    injectResult.accepted ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {injectResult.accepted ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                  {injectResult.accepted ? 'ПРИЁМКА КОДЕРОМ: PASSED (6/6)' : 'ПРИЁМКА: ТРЕБУЕТ ПРОВЕРКИ'}
                </span>
                <span className="font-mono text-slate-500">
                  → {injectResult.outputBaseRel} ({injectResult.files.length} файлов{injectResult.modelFilesWritten && injectResult.modelFilesWritten.length > 0 ? ` + ${injectResult.modelFilesWritten.length} конфиг(ов) моделей` : ''})
                </span>
                <span
                  className={`font-mono ${
                    injectResult.stdioProbe.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  Live MCP stdio: {injectResult.stdioProbe.ok ? `OK (${injectResult.stdioProbe.toolsCount} tools · ${injectResult.stdioProbe.elapsedMs} мс)` : `FAIL (${injectResult.stdioProbe.error})`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleDownloadInjectedBundle}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Скачать JSON-бандл
              </button>
            </div>

            {injectResult.warnings.length > 0 && (
              <div className="text-xs text-amber-700 dark:text-amber-400 space-y-0.5">
                {injectResult.warnings.map((w, idx) => (
                  <div key={idx}>{w}</div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
              {injectResult.acceptanceChecks.map((chk) => (
                <div
                  key={chk.rule}
                  className="p-2.5 rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 space-y-0.5"
                >
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{chk.rule}</span>
                    <span className={chk.passed ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-red-500 font-semibold'}>
                      {chk.passed ? 'PASS' : 'FAIL'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{chk.detail}</div>
                </div>
              ))}
            </div>

            <div className="p-2.5 rounded bg-slate-950 text-emerald-300 font-mono text-[11px] flex flex-wrap items-center justify-between gap-2">
              <span>Команда применения во внешний проект / профиль хоста: {injectResult.applyCommand}</span>
              <span className="text-slate-400">
                Stdio tools: {injectResult.stdioProbe.toolNames.join(', ')}
              </span>
            </div>

            {injectResult.workspaceAppliedPaths.length > 0 && (
              <div className="text-xs font-mono text-emerald-700 dark:text-emerald-400">
                Развёрнуто прямо в проект ({injectResult.workspaceAppliedPaths.length} файлов): {injectResult.workspaceAppliedPaths.slice(0, 6).join(', ')}…
              </div>
            )}

            {/* File selector & preview */}
            {injectResult.files.length > 0 && (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <FileCode2 className="w-3.5 h-3.5 text-blue-600" />
                    Предпросмотр направленных файлов ({injectResult.files.length})
                  </span>
                  <select
                    aria-label="Выбор направленного файла"
                    value={previewFileObj?.relPath ?? ''}
                    onChange={(e) => setPreviewFileRel(e.target.value)}
                    className="px-2.5 py-1 text-xs font-mono rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 max-w-md"
                  >
                    {injectResult.files.map((f) => (
                      <option key={f.relPath} value={f.relPath}>
                        {f.relPath} ({f.bytes} Б)
                      </option>
                    ))}
                  </select>
                </div>
                {previewFileObj && (
                  <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] p-3 space-y-1">
                    <div className="flex flex-wrap justify-between text-[11px] font-mono text-slate-500">
                      <span>{previewFileObj.relPath} — {previewFileObj.purpose}</span>
                      <span>{previewFileObj.bytes} Б · BLAKE3 {previewFileObj.blake3.slice(0, 14)}…</span>
                    </div>
                    <pre className="text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto max-h-56 whitespace-pre-wrap">
                      {previewFileObj.content}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Discovery & Import from Existing Project and Coder Configs */}
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FolderSearch className="w-4 h-4 text-blue-600 shrink-0" />
              Импорт существующих инструментов, навыков, MCP, команд и моделей из проекта и кодеров
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Сканирует папки проекта и конфиги Claude, Codex, Gemini, OpenCode, Antigravity, Cursor — найденное можно забрать в OmniAgents OS и перенаправить дальше
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              aria-label="Подпапка проекта для сканирования"
              type="text"
              value={scanSubdir}
              onChange={(e) => setScanSubdir(e.target.value)}
              placeholder="."
              className="w-36 px-3 py-1.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
            <button
              type="button"
              onClick={handleDiscoverAssets}
              disabled={discoverBusy}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B0F17] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <FolderSearch className="w-3.5 h-3.5 text-blue-600" />
              {discoverBusy ? 'Сканирование...' : 'Сканировать проект и кодеры'}
            </button>
            {discoverResult && discoverResult.assets.length > 0 && (
              <button
                type="button"
                onClick={handleImportDiscovered}
                disabled={importBusy || selectedDiscoveredIds.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Import className="w-3.5 h-3.5" />
                {importBusy ? 'Импорт...' : `Импортировать выбранные (${selectedDiscoveredIds.length})`}
              </button>
            )}
          </div>
        </div>

        <ExplainDisclosure
          compact
          title="Как работает импорт из проекта и кодеров?"
          what="Ищет уже существующие SKILL.md, .mdc правила, .mcp.json / mcp_config.json / .codex/config.toml / opencode.json, slash-команды, скрипты package.json и прописанные модели."
          why="Позволяет объединить разрозненные инструменты из разных кодеров и проектов в единый реестр OmniAgents OS, чтобы затем раздать их в любой другой кодер или вызвать через @ / $ в Рое."
          how="POST /api/direct/discover парсит файлы без отправки во внешнюю сеть, а POST /api/direct/import записывает выбранные элементы в state.skills, state.customMcps, state.slashCommands и state.llmModels."
        />

        {discoverErr && (
          <div role="alert" className="p-3 rounded bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200">
            {discoverErr}
          </div>
        )}
        {importNotice && (
          <div className="p-3 rounded bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">
            {importNotice}
          </div>
        )}

        {discoverResult && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `Все (${discoverResult.assets.length})` },
                    { id: 'skill', label: `Навыки (${discoverResult.assets.filter((a) => a.kind === 'skill').length})` },
                    { id: 'mcp', label: `MCP (${discoverResult.assets.filter((a) => a.kind === 'mcp').length})` },
                    { id: 'command', label: `Команды (${discoverResult.assets.filter((a) => a.kind === 'command').length})` },
                    { id: 'model', label: `Модели (${discoverResult.assets.filter((a) => a.kind === 'model').length})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDiscoverFilter(tab.id)}
                    className={`px-2.5 py-1 rounded border font-medium whitespace-nowrap ${
                      discoverFilter === tab.id
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                        : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] text-slate-500">
                  Источников: {discoverResult.scannedSources.length}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedDiscoveredIds(
                      filteredDiscoveredAssets.filter((a) => !a.alreadyRegistered).map((a) => a.id),
                    )
                  }
                  className="text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Только новые
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedDiscoveredIds(
                      Array.from(new Set([...selectedDiscoveredIds, ...filteredDiscoveredAssets.map((a) => a.id)])),
                    )
                  }
                  className="text-slate-700 dark:text-slate-300 hover:underline"
                >
                  Выбрать видимые
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDiscoveredIds([])}
                  className="text-slate-500 hover:underline"
                >
                  Снять
                </button>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto rounded border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800">
              {filteredDiscoveredAssets.slice(0, 120).map((asset) => {
                const checked = selectedDiscoveredIds.includes(asset.id);
                return (
                  <label
                    key={asset.id}
                    className="flex items-start justify-between gap-3 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedDiscoveredIds((prev) =>
                            prev.includes(asset.id) ? prev.filter((x) => x !== asset.id) : [...prev, asset.id],
                          )
                        }
                        className="mt-0.5 rounded border-slate-300 dark:border-slate-700"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {asset.name}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] text-slate-600 dark:text-slate-300">
                            {asset.kind}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {asset.sourceType === 'coder' ? 'Кодер' : 'Проект'}: {asset.sourceLabel}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {asset.description} · <span className="font-mono">{asset.sourcePath}</span>
                        </div>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-[11px] font-mono ${
                        asset.alreadyRegistered ? 'text-slate-400' : 'text-emerald-600 dark:text-emerald-400 font-medium'
                      }`}
                    >
                      {asset.alreadyRegistered ? 'в реестре' : 'новый'}
                    </span>
                  </label>
                );
              })}
              {filteredDiscoveredAssets.length === 0 && (
                <div className="p-4 text-xs text-slate-500 text-center">
                  По выбранному фильтру активы не найдены.
                </div>
              )}
            </div>
          </div>
        )}
      </section>
      </>)}

      {/* Sub-navigation & Search */}
      {workspaceTab === 'catalog' && (
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('mcp')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'mcp'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            MCP-серверы ({state.mcpServers.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('skills')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'skills'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Навыки SKILL.md ({state.skills.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 flex-1 justify-end min-w-[240px]">
          {subTab === 'mcp' && (
            <select
              aria-label="Фильтр по домену MCP"
              value={selectedDomain}
              onChange={(e) => setSelectedDomain(Number(e.target.value))}
              className="px-2.5 py-1.5 text-xs rounded-md bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 max-w-[230px]"
            >
              <option value={0}>Все 10 доменов ({state.mcpServers.length})</option>
              {domains.map(([id, name]) => (
                <option key={id} value={id}>
                  {id}. {name} ({state.mcpServers.filter((s) => s.domainId === id).length})
                </option>
              ))}
            </select>
          )}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Поиск через omni_discover_tools или фильтр навыков"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={subTab === 'mcp' ? 'Фильтр MCP и тулов...' : 'Фильтр SKILL.md...'}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>
      </div>
      )}

      {/* External Streamable HTTP MCP Hub */}
      {workspaceTab === 'rpc' && (<>
      <ExternalMcpHubCard servers={state.mcpServers} onRefresh={onRefresh} />

      {/* Live MCP JSON-RPC 2.0 Interactive Executor */}
      <div className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
              JSON-RPC 2.0 (/api/mcp/rpc · {rpcTools.length || 40} инструментов):
            </span>
            <button
              type="button"
              onClick={() => handleRpcTest('initialize')}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              initialize
            </button>
            <button
              type="button"
              onClick={() => handleRpcTest('tools/list')}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              tools/list
            </button>
            <button
              type="button"
              disabled={benchBusy}
              onClick={handleRunMcpBenchmark}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-medium hover:bg-emerald-500/20 disabled:opacity-50"
            >
              <Activity className="w-3.5 h-3.5" />
              {benchBusy ? 'Тестирую 12 тулов…' : 'Бенчмарк MCP (12 тулов)'}
            </button>
          </div>
          {rpcLatencyMs !== null && (
            <span className="font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
              RPC ответ: {rpcLatencyMs} мс
            </span>
          )}
        </div>

        {benchReport && (
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-emerald-500/30 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                Живой MCP-бенчмарк: {benchReport.passed} / {benchReport.totalTools} OK · Среднее {benchReport.avgLatencyMs} мс · Всего {benchReport.totalDurationMs} мс
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500">
                <span>Merkle BLAKE3: {benchReport.merkleBlake3.slice(0, 14)}…</span>
                <button type="button" onClick={() => setBenchReport(null)} className="text-slate-400 hover:text-slate-200">
                  Скрыть
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {benchReport.results.map((r) => (
                <div
                  key={r.tool}
                  className={`p-2 rounded border font-mono text-[11px] ${
                    r.ok
                      ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]'
                      : 'border-red-400/50 bg-red-50 dark:bg-red-950/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{r.tool}</span>
                    <span className={r.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-500'}>
                      {r.ok ? `${r.latencyMs} мс` : 'ERR'}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 flex justify-between mt-0.5">
                    <span>{r.category}</span>
                    <span>{r.payloadBytes} Б · {r.blake3.slice(0, 8)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start text-xs">
          <div className="lg:col-span-5 space-y-1">
            <label htmlFor="rpc-tool-select" className="block text-[11px] text-slate-500">
              Инструмент MCP (tools/call):
            </label>
            <select
              id="rpc-tool-select"
              value={selectedRpcTool}
              onChange={(e) => {
                const name = e.target.value;
                setSelectedRpcTool(name);
                const preset = DEFAULT_RPC_ARGS[name] ?? {};
                setRpcArgsJson(JSON.stringify(preset, null, 2));
              }}
              className="w-full px-2.5 py-2 font-mono rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            >
              {(rpcTools.length > 0 ? rpcTools : Object.keys(DEFAULT_RPC_ARGS).map((n) => ({ name: n, description: '' }))).map((t) => (
                <option key={t.name} value={t.name}>
                  {t.name}{t.description ? ` — ${t.description.slice(0, 56)}` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-5 space-y-1">
            <label htmlFor="rpc-args-json" className="block text-[11px] text-slate-500">
              Аргументы JSON (arguments):
            </label>
            <textarea
              id="rpc-args-json"
              rows={2}
              value={rpcArgsJson}
              onChange={(e) => setRpcArgsJson(e.target.value)}
              className="w-full px-2.5 py-1.5 font-mono rounded bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="lg:col-span-2 lg:pt-5">
            <button
              type="button"
              onClick={() => handleRpcTest('tools/call', selectedRpcTool)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              Вызвать tools/call
            </button>
          </div>
        </div>

        <ExplainDisclosure
          compact
          title="Что такое JSON-RPC 2.0 (/api/mcp/rpc) и вызов инструментов?"
          what="Прямой стандартный протокол MCP (Model Context Protocol), по которому агенты инициализируют сессию (initialize), запрашивают схемы инструментов (tools/list) и выполняют любой из 40 живых серверных инструментов (tools/call)."
          why="Позволяет прямо в браузере передать произвольные JSON-аргументы любому MCP-инструменту и убедиться, что сервер реально отвечает, а не является макетом."
          how="POST /api/mcp/rpc в server.ts + локальный stdio мост scripts/omni-mcp-stdio.mjs для запуска из внешних CLI-агентов."
        />
      </div>
      </>)}

      {workspaceTab === 'rpc' && invokeOutput && (
        <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-2.5">
          {lastInvokedTool && workspaceTab !== 'rpc' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono font-semibold text-emerald-800 dark:text-emerald-300">
                {lastInvokedTool.serverId}::{lastInvokedTool.toolName}
              </span>
              <button
                type="button"
                onClick={() => openInRpcPlayground(lastInvokedTool.serverId, lastInvokedTool.toolName)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-medium transition-colors"
              >
                Открыть в JSON-RPC Playground →
              </button>
            </div>
          )}
          <pre className="text-xs font-mono text-emerald-900 dark:text-emerald-200 whitespace-pre-wrap overflow-x-auto max-h-72">
            {invokeOutput}
          </pre>
        </div>
      )}
      {invokeError && (
        <div role="alert" className="p-4 text-sm rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-800 dark:text-red-200">
          {invokeError}
        </div>
      )}

      {workspaceTab === 'catalog' && (subTab === 'mcp' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LEFT MASTER: Scrollable Filtered MCP Server Catalog */}
          <div className="lg:col-span-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E131F] flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                Серверы ({filteredMcp.length})
              </span>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMode('selected');
                    setSelectedMcpIds(Array.from(new Set([...selectedMcpIds, ...filteredMcp.map((s) => s.id)])));
                  }}
                  className="text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Выбрать все
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectionMode('selected');
                    setSelectedMcpIds([]);
                  }}
                  className="text-slate-500 hover:underline"
                >
                  Снять
                </button>
              </div>
            </div>
            <div className="max-h-[590px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
              {filteredMcp.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  По фильтру серверов не найдено.
                </div>
              ) : (
                filteredMcp.map((srv) => {
                  const checked = selectionMode === 'all' || selectedMcpIds.includes(srv.id);
                  const active = inspectedMcp?.id === srv.id;
                  return (
                    <div
                      key={srv.id}
                      className={`px-3 py-2.5 flex items-start gap-2.5 transition-colors ${
                        active
                          ? 'bg-blue-50/70 dark:bg-blue-950/30 border-l-2 border-l-blue-600'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <input
                        type="checkbox"
                        aria-label={`Выбрать MCP ${srv.id}`}
                        checked={checked}
                        onChange={() => toggleId(selectedMcpIds, srv.id, setSelectedMcpIds)}
                        className="mt-1 rounded border-slate-300 dark:border-slate-700 shrink-0"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setInspectedMcpId(srv.id);
                          setSelectedMcpTool(srv.tools[0] ?? '');
                          setInvokeError(null);
                        }}
                        className="flex-1 min-w-0 text-left space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {srv.id}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400 shrink-0 tabular-nums">
                            {srv.tools.length} т.
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {srv.domainId}. {srv.domainName} · {srv.stack}
                        </div>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* RIGHT DETAIL: Live MCP Inspector & Inline Tool Executor */}
          <div className="lg:col-span-7 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 p-4 space-y-4">
            {inspectedMcp ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                        {inspectedMcp.id}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] text-slate-600 dark:text-slate-300">
                        {inspectedMcp.stack}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Домен {inspectedMcp.domainId}: {inspectedMcp.domainName}
                    </div>
                    <p className="text-xs text-slate-700 dark:text-slate-300 pt-1">
                      {inspectedMcp.capabilities}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openInRpcPlayground(inspectedMcp.id, selectedMcpTool || inspectedMcp.tools[0] || '')}
                      className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500"
                    >
                      В JSON-RPC
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleInvokeMcp(inspectedMcp.id, selectedMcpTool || inspectedMcp.tools[0])}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold"
                    >
                      <Play className="w-3.5 h-3.5" />
                      Вызвать инструмент
                    </button>
                  </div>
                </div>

                {/* Exposed Tools Chips */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Доступные инструменты сервера ({inspectedMcp.tools.length}) — нажмите для выбора:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {inspectedMcp.tools.map((tool) => {
                      const activeTool = (selectedMcpTool || inspectedMcp.tools[0]) === tool;
                      return (
                        <button
                          key={tool}
                          type="button"
                          onClick={() => setSelectedMcpTool(tool)}
                          className={`px-2.5 py-1 rounded-md border font-mono text-[11px] transition-colors ${
                            activeTool
                              ? 'border-blue-500 bg-blue-600 text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-blue-400'
                          }`}
                        >
                          {tool}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Inline Execution Output */}
                {invokeOutput ? (
                  <div className="p-3.5 rounded-md bg-[#060911] border border-emerald-800/50 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono text-emerald-400">
                      <span className="font-semibold">Ответ живого сервера</span>
                      <button
                        type="button"
                        onClick={() => setInvokeOutput(null)}
                        className="text-slate-400 hover:text-white"
                      >
                        Очистить
                      </button>
                    </div>
                    <pre className="text-xs font-mono text-emerald-200 whitespace-pre-wrap overflow-x-auto max-h-64 leading-relaxed p-2 rounded bg-black/40 border border-emerald-950">
                      {invokeOutput}
                    </pre>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(invokeOutput);
                        }}
                        className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-emerald-500 font-mono text-[10px] text-slate-700 dark:text-slate-300 inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3 text-emerald-500" />
                        Скопировать
                      </button>
                      <button
                        type="button"
                        onClick={() => openInRpcPlayground(inspectedMcp.id, selectedMcpTool || inspectedMcp.tools[0])}
                        className="px-2.5 py-1 rounded border border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-mono text-[10px] inline-flex items-center gap-1"
                      >
                        <Play className="w-3 h-3" />
                        Открыть в RPC Playground
                      </button>
                      {onPlanInOrchestrator && (
                        <button
                          type="button"
                          onClick={() => {
                            const prompt = `Сформировать автономный DAG с вызовом MCP сервера «${inspectedMcp.id}» (инструмент ${selectedMcpTool || inspectedMcp.tools[0]}) для проекта.`;
                            onPlanInOrchestrator(prompt);
                          }}
                          className="px-2.5 py-1 rounded border border-indigo-500/40 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-mono text-[10px] inline-flex items-center gap-1"
                        >
                          <Workflow className="w-3 h-3" />
                          Синтезировать DAG
                        </button>
                      )}
                      {onOpenAgentsTab && (
                        <button
                          type="button"
                          onClick={() => onOpenAgentsTab()}
                          className="px-2.5 py-1 rounded border border-purple-500/40 bg-purple-500/10 text-purple-600 dark:text-purple-400 font-mono text-[10px] inline-flex items-center gap-1"
                        >
                          <Send className="w-3 h-3" />
                          В сессию агента
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-6 rounded-md border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                    Выберите любой инструмент выше и нажмите «Вызвать инструмент» для проверки живого ответа с BLAKE3 контролем.
                  </div>
                )}
              </>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500">
                Выберите MCP-сервер из списка слева для инспекции и вызова.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* LEFT MASTER: Compact Scrollable SKILL.md Library */}
          <div className="lg:col-span-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0E131F] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                Навыки ({filteredSkills.length})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSkillRightMode('create')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium ${
                    skillRightMode === 'create'
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500'
                  }`}
                >
                  <Plus className="w-3 h-3" />
                  Создать
                </button>
                <button
                  type="button"
                  onClick={() => setSkillRightMode('import')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium ${
                    skillRightMode === 'import'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
                  }`}
                >
                  <Import className="w-3 h-3" />
                  Импорт URL
                </button>
              </div>
            </div>

            <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setSelectionMode('selected');
                  setSelectedSkillIds(Array.from(new Set([...selectedSkillIds, ...filteredSkills.map((s) => s.id)])));
                }}
                className="text-blue-600 dark:text-blue-400 hover:underline"
              >
                Выбрать все видимые
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectionMode('selected');
                  setSelectedSkillIds([]);
                }}
                className="text-slate-500 hover:underline"
              >
                Снять выбор
              </button>
            </div>

            <div className="max-h-[560px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
              {filteredSkills.map((sk) => {
                const checked = selectionMode === 'all' || selectedSkillIds.includes(sk.id);
                const active = skillRightMode === 'editor' && inspectedSkillId === sk.id;
                return (
                  <div
                    key={sk.id}
                    className={`px-3 py-2.5 flex items-start gap-2.5 transition-colors ${
                      active
                        ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-l-2 border-l-indigo-600'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Выбрать навык ${sk.id}`}
                      checked={checked}
                      onChange={() => toggleId(selectedSkillIds, sk.id, setSelectedSkillIds)}
                      className="mt-1 rounded border-slate-300 dark:border-slate-700 shrink-0"
                    />
                    <button
                      type="button"
                      onClick={() => void handleOpenSkillEditor(sk.id)}
                      className="flex-1 min-w-0 text-left space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          <span className="text-slate-400 mr-1.5 tabular-nums">{String(sk.index).padStart(2, '0')}</span>
                          {sk.id}
                        </span>
                        <span className="text-[10px] text-slate-400 shrink-0">{sk.category}</span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">{sk.title}</div>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* RIGHT DETAIL: Live SKILL.md Editor / Create Skill / GitHub URL Import */}
          <div className="lg:col-span-7 space-y-4">
            {skillRightMode === 'create' && (
              <section className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Создать новый инженерный навык (SKILL.md + Shadow Eval)
                  </h3>
                  <button
                    type="button"
                    onClick={() => setSkillRightMode('editor')}
                    className="text-xs text-slate-500 hover:text-slate-200"
                  >
                    К редактору
                  </button>
                </div>
                {skillNotice && (
                  <div className="text-xs text-emerald-700 dark:text-emerald-400">{skillNotice}</div>
                )}
                <form onSubmit={handleAddAgentSkill} className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                  <input
                    aria-label="ID нового навыка"
                    type="text"
                    value={newSkillId}
                    onChange={(e) => setNewSkillId(e.target.value)}
                    placeholder="id-навыка (напр. rust-simd-audit)"
                    className="md:col-span-6 px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                  <input
                    aria-label="Ключевые слова навыка"
                    type="text"
                    value={newSkillKeywords}
                    onChange={(e) => setNewSkillKeywords(e.target.value)}
                    placeholder="ключевые слова через запятую"
                    className="md:col-span-6 px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                  <input
                    aria-label="Название навыка"
                    type="text"
                    value={newSkillTitle}
                    onChange={(e) => setNewSkillTitle(e.target.value)}
                    placeholder="Название и назначение навыка"
                    className="md:col-span-12 px-3 py-2 text-xs rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                  <textarea
                    aria-label="Правило compact.md для нового навыка"
                    rows={5}
                    value={newSkillBody}
                    onChange={(e) => setNewSkillBody(e.target.value)}
                    placeholder="Компактная инструкция (compact.md <= 1200 токенов) для Tier 0/1..."
                    className="md:col-span-12 px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    className="md:col-span-4 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-blue-600 text-white hover:bg-blue-700"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Записать SKILL.md на диск
                  </button>
                </form>
              </section>
            )}

            {skillRightMode === 'import' && (
              <section className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Импорт SKILL.md с GitHub / URL или Markdown
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Фильтрация секретов, проверка лимита 24 КБ и регистрация в SkillRouter v2
                    </p>
                  </div>
                  <div className="inline-flex p-0.5 rounded bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setUrlImportMode('url')}
                      className={`px-2.5 py-1 rounded font-medium ${urlImportMode === 'url' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
                    >
                      GitHub / URL
                    </button>
                    <button
                      type="button"
                      onClick={() => setUrlImportMode('markdown')}
                      className={`px-2.5 py-1 rounded font-medium ${urlImportMode === 'markdown' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
                    >
                      Markdown (Airgap)
                    </button>
                  </div>
                </div>

                {urlImportOk && (
                  <div role="status" className="p-2.5 text-xs rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300">
                    {urlImportOk}
                  </div>
                )}
                {urlImportErr && (
                  <div role="alert" className="p-2.5 text-xs rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">
                    {urlImportErr}
                  </div>
                )}

                <form onSubmit={(e) => void handleImportRemoteSkill(e)} className="space-y-2.5">
                  {urlImportMode === 'url' ? (
                    <input
                      aria-label="Публичный URL файла SKILL.md"
                      type="url"
                      required
                      value={importSkillUrl}
                      onChange={(e) => setImportSkillUrl(e.target.value)}
                      placeholder="https://github.com/owner/repo/blob/main/skills/my-skill/SKILL.md"
                      className="w-full px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    />
                  ) : (
                    <textarea
                      aria-label="Содержимое SKILL.md для офлайн-импорта"
                      rows={5}
                      required
                      value={importSkillMd}
                      onChange={(e) => setImportSkillMd(e.target.value)}
                      placeholder="---\nname: my-custom-skill\ndescription: Короткое описание\n---\n# Правила навыка..."
                      className="w-full px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    />
                  )}
                  <div className="flex gap-2">
                    <input
                      aria-label="Слаг навыка (необязательно)"
                      type="text"
                      value={importSkillSlug}
                      onChange={(e) => setImportSkillSlug(e.target.value)}
                      placeholder="slug (опц., напр. prisma-audit)"
                      className="flex-1 px-3 py-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={urlImportBusy}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <Import className="w-3.5 h-3.5" />
                      {urlImportBusy ? 'Импорт…' : 'Импортировать'}
                    </button>
                  </div>
                </form>
              </section>
            )}

            {skillRightMode === 'editor' && (
              editingSkill ? (
                <section className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono truncate">
                        {editingSkill.skillMdRel}
                      </h3>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                        BLAKE3: {editingSkill.blake3.slice(0, 14)} · Лимит 24 КБ:{' '}
                        <span className={editingSkill.withinByteBudget ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-red-500 font-semibold'}>
                          {editingSkill.withinByteBudget ? 'OK' : 'ПРЕВЫШЕН'}
                        </span>{' '}
                        ({new TextEncoder().encode(editSkillMd).length} / {editingSkill.antigravityLimitBytes} Б)
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onPlanInOrchestrator && (
                        <button
                          type="button"
                          onClick={() => {
                            const prompt = `Сформировать автономный DAG с применением навыка @${editingSkill.skillId} для аудита проекта.`;
                            onPlanInOrchestrator(prompt);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20"
                        >
                          <Workflow className="w-3.5 h-3.5" />
                          В DAG
                        </button>
                      )}
                      {onOpenAgentsTab && (
                        <button
                          type="button"
                          onClick={() => onOpenAgentsTab()}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-purple-500/40 bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-500/20"
                        >
                          <Send className="w-3.5 h-3.5" />
                          В сессию
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={editBusy}
                        onClick={handleSaveSkillEditor}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 shrink-0"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {editBusy ? 'Сохранение…' : 'Сохранить (+CAS бэкап)'}
                      </button>
                    </div>
                  </div>

                  {editSaveNotice && (
                    <div role="status" className="p-2 text-xs rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300">
                      {editSaveNotice}
                    </div>
                  )}
                  {editError && (
                    <div role="alert" className="p-2 text-xs rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300">
                      {editError}
                    </div>
                  )}

                  <div className="space-y-3">
                    <div className="space-y-1">
                      <label htmlFor="edit-skill-md" className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        SKILL.md (~{Math.ceil(editSkillMd.length / 3.8)} ток.)
                      </label>
                      <textarea
                        id="edit-skill-md"
                        rows={8}
                        value={editSkillMd}
                        onChange={(e) => setEditSkillMd(e.target.value)}
                        className="w-full p-2.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="edit-compact-md" className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                        compact.md (~{Math.ceil(editCompactMd.length / 3.8)} ток. · Tier 0/1)
                      </label>
                      <textarea
                        id="edit-compact-md"
                        rows={5}
                        value={editCompactMd}
                        onChange={(e) => setEditCompactMd(e.target.value)}
                        className="w-full p-2.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                </section>
              ) : (
                <div className="p-8 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
                  {editBusy ? 'Загрузка файлов SKILL.md…' : 'Выберите любой навык слева для просмотра и редактирования на диске.'}
                </div>
              )
            )}
          </div>
        </div>
      ))}
    </div>
  );
};
