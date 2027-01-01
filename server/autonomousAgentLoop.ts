import crypto from 'node:crypto';
import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';
import { applySurgicalEdit, buildNewFileUnifiedDiff } from '../src/engine/agent_edit_helpers';
import {
  getIdeGitDiff,
  getIdeGitStatus,
  runWorkspaceTests,
  runWorkspaceTypecheck,
} from '../src/engine/ide_workbench';
import {
  batReadFile,
  deltaUnifiedDiff,
  fdFindFiles,
  rgSearchWorkspace,
} from '../src/engine/native_toolkit';
import { readSkillFilesFromDisk, resolveSafeWorkspacePath } from '../src/engine/workspace_inspector';
import type {
  ExecutionMode,
  PermissionPolicy,
  ReasoningEffort,
  RemoteCoderKind,
  SessionDiffProposal,
  SessionTodoItem,
  SessionToolCallTrace,
} from '../src/engine/remote_agent_bridge';

export const AUTONOMOUS_AGENT_MODEL = 'gemini-3.5-flash-lite';

export interface AutonomousAgentLoopParams {
  workspaceRoot: string;
  coder: RemoteCoderKind;
  executionMode: ExecutionMode;
  reasoningEffort: ReasoningEffort;
  permissionPolicy: PermissionPolicy;
  customRules?: string;
  userPrompt: string;
  attachedSnippets?: string[];
  recentHistory?: Array<{ role: 'user' | 'agent'; content: string }>;
  isCancelled: () => boolean;
  onToolStep: (trace: SessionToolCallTrace) => void;
  onCreateDiffProposal: (input: {
    filePath: string;
    title: string;
    originalContent: string;
    proposedContent: string;
    unifiedDiff: string;
    addedLines: number;
    removedLines: number;
  }) => SessionDiffProposal | null;
  onSetTodos: (items: SessionTodoItem[]) => void;
  onRunSafeCommand: (command: string) => Promise<{
    allowed: boolean;
    verdict?: string;
    reason?: string;
    exitCode?: number;
    durationMs?: number;
    stdout?: string;
    stderr?: string;
  }>;
  pinnedSkillGuides?: Array<{ id: string; title: string; content: string }>;
  externalMcpSummaries?: Array<{ id: string; url: string; tools: string[] }>;
  onCallExternalMcp?: (
    serverId: string,
    toolName: string,
    args: Record<string, unknown>,
  ) => Promise<{ ok: boolean; status: 'ok' | 'error' | 'blocked'; output: string }>;
  onCallOmniMcp?: (
    toolName: string,
    args: Record<string, unknown>,
    serverHint?: string,
  ) => Promise<{ ok: boolean; status: 'ok' | 'error' | 'blocked'; output: string }>;
}

export interface AutonomousAgentLoopResult {
  ok: boolean;
  reply: string;
  toolCalls: SessionToolCallTrace[];
  createdDiffIds: string[];
  roundsUsed: number;
  error?: string;
}

function mkTrace(
  tool: string,
  args: string,
  status: SessionToolCallTrace['status'],
  durationMs: number,
  output: string,
  files?: string[],
): SessionToolCallTrace {
  return {
    id: `tc-${crypto.randomBytes(3).toString('hex')}`,
    tool,
    args: args.slice(0, 160),
    status,
    durationMs: Math.max(1, Math.round(durationMs)),
    output: output.slice(0, 1400),
    files: files && files.length > 0 ? Array.from(new Set(files)).slice(0, 12) : undefined,
  };
}

function parseArgs(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // ignore
    }
  }
  return {};
}

function getAiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildToolDeclarations(canMutate: boolean, hasExternalMcps: boolean, hasOmniMcp = false) {
  const base: Array<Record<string, unknown>> = [
    {
      type: 'function',
      name: 'list_files',
      description: 'Find workspace files matching an optional substring query using fd-native.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional filename substring filter, e.g. "remote" or "Mobile".' },
          subDir: { type: 'string', description: 'Optional subdirectory relative to repo root, e.g. "src" or "server".' },
          maxResults: { type: 'number', description: 'Maximum files to return (1-40).' },
        },
      },
    },
    {
      type: 'function',
      name: 'search_code',
      description: 'Search text across workspace source files using ripgrep-native. Returns file:line matches.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Exact substring or identifier to search for.' },
          subDir: { type: 'string', description: 'Optional relative subdirectory, e.g. "src" or "server".' },
          maxMatches: { type: 'number', description: 'Maximum matches to return (1-30).' },
        },
        required: ['query'],
      },
    },
    {
      type: 'function',
      name: 'read_file',
      description: 'Read a numbered slice of a workspace file (confined to repo root). Always read a file before proposing edits.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative path from workspace root, e.g. "src/App.tsx".' },
          startLine: { type: 'number', description: '1-based start line (default 1).' },
          endLine: { type: 'number', description: '1-based end line (default 120, max 200 lines per call).' },
        },
        required: ['path'],
      },
    },
    {
      type: 'function',
      name: 'git_status',
      description: 'Inspect live git branch, staged/unstaged changed files, and recent commits in the workspace. Treat its result as authoritative (even if recentCommits is empty).',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
    {
      type: 'function',
      name: 'git_diff',
      description: 'Read live git diff (unstaged or staged) for the entire workspace or a single relative path.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Optional relative path to inspect.' },
          staged: { type: 'boolean', description: 'If true, inspect staged index diff (--cached).' },
        },
      },
    },
    {
      type: 'function',
      name: 'set_plan',
      description: 'Save a structured checklist of concrete steps to the session Plan tab.',
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                detail: { type: 'string' },
              },
              required: ['title'],
            },
          },
        },
        required: ['items'],
      },
    },
    {
      type: 'function',
      name: 'typecheck',
      description:
        'Run TypeScript compiler check across the workspace (npx tsc --noEmit). Returns compilation errors or zero-error confirmation.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
    {
      type: 'function',
      name: 'test_run',
      description:
        'Run automated test runner (npx tsx --test) to verify code execution and prevent regressions.',
      parameters: {
        type: 'object',
        properties: {
          testPath: {
            type: 'string',
            description: 'Optional path to specific test file (e.g. "src/engine/omni_engines.test.ts").',
          },
        },
      },
    },
    {
      type: 'function',
      name: 'read_skill',
      description: 'Read an engineering SKILL.md guide from disk by skill ID or keyword (e.g. "rust-systems-strict").',
      parameters: {
        type: 'object',
        properties: {
          skillId: { type: 'string', description: 'Skill ID or directory slug.' },
        },
        required: ['skillId'],
      },
    },
  ];

  if (hasOmniMcp) {
    base.push({
      type: 'function',
      name: 'call_omni_mcp',
      description:
        'Call any of the 37 built-in OmniAgents MCP tools (omni_discover_tools, omni_ast_skeleton, omni_ast_grep, omni_rg_search, omni_gitleaks_scan, omni_dcg_evaluate, omni_d2_render, omni_openresearch, omni_3d_inspect, omni_allsports_biomechanics_audit).',
      parameters: {
        type: 'object',
        properties: {
          toolName: { type: 'string', description: 'Built-in MCP tool name, e.g. "omni_ast_skeleton" or "omni_gitleaks_scan".' },
          args: { type: 'object', description: 'JSON arguments for the tool.' },
          serverHint: { type: 'string', description: 'Optional MCP server ID hint.' },
        },
        required: ['toolName'],
      },
    });
  }

  if (hasExternalMcps) {
    base.push({
      type: 'function',
      name: 'call_external_mcp',
      description: 'Invoke a tool on one of the connected external Streamable HTTP MCP servers.',
      parameters: {
        type: 'object',
        properties: {
          serverId: { type: 'string', description: 'ID or name of the connected external MCP server.' },
          toolName: { type: 'string', description: 'Tool name exposed by that server.' },
          args: { type: 'object', description: 'JSON arguments object for the tool.' },
        },
        required: ['serverId', 'toolName'],
      },
    });
  }

  if (canMutate) {
    base.push(
      {
        type: 'function',
        name: 'propose_edit',
        description:
          'Propose a real surgical code edit to an EXISTING file as a Unified Diff for operator review/Apply. First call read_file and copy the exact unique searchText verbatim (including indentation).',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Relative path to existing workspace file.' },
            searchText: { type: 'string', description: 'Exact unique existing code snippet to replace.' },
            replaceText: { type: 'string', description: 'Replacement code snippet.' },
            title: { type: 'string', description: 'Short Russian description of why this change is made.' },
          },
          required: ['path', 'searchText', 'replaceText', 'title'],
        },
      },
      {
        type: 'function',
        name: 'create_file_proposal',
        description:
          'Propose creating a brand-new workspace file as a Unified Diff for operator review/Apply. Fails if the file already exists (use propose_edit instead).',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Relative path for the new file (e.g. "src/utils/foo.ts").' },
            content: { type: 'string', description: 'Full UTF-8 content of the new file.' },
            title: { type: 'string', description: 'Short Russian description of why this file is created.' },
          },
          required: ['path', 'content', 'title'],
        },
      },
      {
        type: 'function',
        name: 'run_command',
        description:
          'Run a DCG-guarded command in the workspace (e.g. "node -v", "npm test", "npm run lint", "npx tsc --noEmit", "rg foo", "fd bar", "gitleaks src"). Destructive commands are blocked.',
        parameters: {
          type: 'object',
          properties: {
            command: { type: 'string', description: 'Shell command to execute through DCG Guard.' },
          },
          required: ['command'],
        },
      },
    );
  }

  return base;
}

export async function runAutonomousAgentLoop(
  params: AutonomousAgentLoopParams,
): Promise<AutonomousAgentLoopResult> {
  if (!process.env.GEMINI_API_KEY) {
    return {
      ok: false,
      reply: '',
      toolCalls: [],
      createdDiffIds: [],
      roundsUsed: 0,
      error: 'GEMINI_API_KEY не задан',
    };
  }

  const ai = getAiClient();
  const canMutate =
    (params.executionMode === 'agent' || params.executionMode === 'auto') &&
    params.permissionPolicy !== 'read_only';
  const maxRounds =
    params.executionMode === 'ask' || params.executionMode === 'plan'
      ? 4
      : params.reasoningEffort === 'high'
        ? 6
        : 5;

  const hasExternalMcps = Boolean(params.onCallExternalMcp) && (params.externalMcpSummaries?.length ?? 0) > 0;
  const hasOmniMcp = Boolean(params.onCallOmniMcp);
  const tools = buildToolDeclarations(canMutate, hasExternalMcps, hasOmniMcp);
  const rulesText = params.customRules?.trim()
    ? `\nОбязательные правила сессии:\n${params.customRules.trim()}\n`
    : '';
  const pinnedSkillsText =
    params.pinnedSkillGuides && params.pinnedSkillGuides.length > 0
      ? `\nЗакреплённые навыки сессии (обязательно применяй их правила):\n${params.pinnedSkillGuides
          .map((s) => `### ${s.id} (${s.title})\n${s.content.slice(0, 1000)}`)
          .join('\n\n')}\n`
      : '';
  const externalMcpText =
    hasExternalMcps && params.externalMcpSummaries
      ? `\nПодключённые внешние Streamable HTTP MCP-серверы (вызов через call_external_mcp):\n${params.externalMcpSummaries
          .map((m) => `• ${m.id} (${m.url}) — инструменты: ${m.tools.slice(0, 15).join(', ')}`)
          .join('\n')}\n`
      : '';
  const systemInstruction = [
    `Ты автономный инженерный AI-агент (${params.coder}) внутри OmniAgents OS.`,
    `Режим: ${params.executionMode.toUpperCase()} · Усилие: ${params.reasoningEffort} · Права: ${params.permissionPolicy}.`,
    'Отвечай строго на русском, конкретно и по делу, ссылаясь на реальные файлы формата path/to/file.ts:line.',
    'Всегда используй инструменты (list_files, search_code, read_file, git_status, git_diff, read_skill) для проверки фактов на диске — НЕ выдумывай имена файлов, функции, строки или коммиты.',
    canMutate
      ? 'Если задача требует правок существующего файла: сначала прочитай его через read_file, затем вызови propose_edit с точным уникальным searchText. Для создания нового файла используй create_file_proposal. Никогда не говори, что изменил/создал файл, если инструмент не вернул status="ok".'
      : 'Режим только для чтения/планирования: не пытайся менять файлы на диске. При необходимости в режиме PLAN вызови set_plan с конкретными шагами.',
    rulesText,
    pinnedSkillsText,
    externalMcpText,
  ]
    .filter(Boolean)
    .join('\n');

  const historyContext = (params.recentHistory ?? [])
    .slice(-4)
    .map((m) => `[${m.role === 'user' ? 'Пользователь' : 'Агент'}]: ${m.content.slice(0, 400)}`)
    .join('\n');

  const initialTextParts = [
    historyContext ? `Контекст предыдущих сообщений:\n${historyContext}` : '',
    params.attachedSnippets && params.attachedSnippets.length > 0
      ? `Прикреплённые @файлы:\n${params.attachedSnippets.join('\n\n').slice(0, 6000)}`
      : '',
    `Текущая задача:\n${params.userPrompt}`,
  ].filter(Boolean);

  // Full turn history kept client-side so we can safely use store: false
  const turnHistory: Array<Record<string, unknown>> = [
    {
      type: 'user_input',
      content: [{ type: 'text', text: initialTextParts.join('\n\n') }],
    },
  ];

  const toolCalls: SessionToolCallTrace[] = [];
  const createdDiffIds: string[] = [];
  let roundsUsed = 0;

  for (let round = 0; round < maxRounds; round++) {
    if (params.isCancelled()) {
      return {
        ok: false,
        reply: 'Выполнение остановлено оператором.',
        toolCalls,
        createdDiffIds,
        roundsUsed,
        error: 'cancelled',
      };
    }

    roundsUsed = round + 1;
    let interaction: Awaited<ReturnType<typeof ai.interactions.create>>;
    try {
      interaction = await ai.interactions.create({
        model: AUTONOMOUS_AGENT_MODEL,
        system_instruction: systemInstruction,
        input: turnHistory as never,
        tools: tools as never,
        generation_config: {
          thinking_level: params.reasoningEffort === 'high' ? 'medium' : 'low',
        },
        store: false,
      });
    } catch (err) {
      const errMsg = (err as Error).message || String(err);
      const t = mkTrace('gemini_agent_turn', `round=${roundsUsed}`, 'error', 10, errMsg);
      toolCalls.push(t);
      params.onToolStep(t);
      return {
        ok: false,
        reply: '',
        toolCalls,
        createdDiffIds,
        roundsUsed,
        error: errMsg,
      };
    }

    const steps = (interaction.steps ?? []) as Array<Record<string, unknown>>;
    if (steps.length > 0) {
      turnHistory.push(...steps);
    }

    const functionCalls = steps.filter((s) => s.type === 'function_call');
    if (functionCalls.length === 0) {
      const outText = (interaction.output_text ?? '').trim();
      return {
        ok: Boolean(outText),
        reply: outText || 'Агент завершил проверку без дополнительного текстового вывода.',
        toolCalls,
        createdDiffIds,
        roundsUsed,
      };
    }

    const resultSteps: Array<Record<string, unknown>> = [];
    for (const fc of functionCalls) {
      if (params.isCancelled()) break;
      const callId = String(fc.id ?? `call-${crypto.randomBytes(3).toString('hex')}`);
      const fnName = String(fc.name ?? '');
      const args = parseArgs(fc.arguments);
      const tStart = Date.now();
      let payload: Record<string, unknown>;
      let traceStatus: SessionToolCallTrace['status'] = 'ok';
      let traceArgs = '';
      let traceFiles: string[] | undefined;

      try {
        if (fnName === 'list_files') {
          const query = typeof args.query === 'string' ? args.query : '';
          const subDir = typeof args.subDir === 'string' && args.subDir.trim() ? args.subDir.trim() : undefined;
          const maxResults = Math.min(40, Math.max(1, Number(args.maxResults ?? 20)));
          traceArgs = `${subDir ?? '.'}/${query || '*'}`;
          const fd = fdFindFiles(params.workspaceRoot, query, { subDir, maxResults });
          traceFiles = fd.files.map((f) => f.path);
          payload = {
            totalScanned: fd.totalScanned,
            files: fd.files.map((f) => ({ path: f.path, bytes: f.bytes })),
          };
        } else if (fnName === 'search_code') {
          const query = String(args.query ?? '').trim();
          const subDir = typeof args.subDir === 'string' && args.subDir.trim() ? args.subDir.trim() : undefined;
          const maxMatches = Math.min(30, Math.max(1, Number(args.maxMatches ?? 15)));
          traceArgs = `${query}${subDir ? ` @ ${subDir}` : ''}`;
          if (!query) throw new Error('Пустой query для search_code');
          const rg = rgSearchWorkspace(params.workspaceRoot, query, { subDir, maxMatches });
          traceFiles = rg.matches.map((m) => m.file);
          payload = {
            filesScanned: rg.filesScanned,
            matches: rg.matches.map((m) => ({
              file: m.file,
              line: m.line,
              text: m.text.trim().slice(0, 180),
            })),
          };
        } else if (fnName === 'read_file') {
          const relPath = String(args.path ?? '').trim();
          const startLine = Math.max(1, Number(args.startLine ?? 1));
          const requestedEnd = Number(args.endLine ?? startLine + 119);
          const endLine = Math.max(startLine, Math.min(startLine + 199, requestedEnd));
          traceArgs = `${relPath}:${startLine}-${endLine}`;
          const bat = batReadFile(params.workspaceRoot, relPath, startLine, endLine);
          const safeRead = resolveSafeWorkspacePath(params.workspaceRoot, relPath);
          const rawLines = fs.readFileSync(safeRead.abs, 'utf-8').split('\n');
          const rawSlice = rawLines.slice(startLine - 1, endLine).join('\n').slice(0, 10000);
          traceFiles = [bat.file];
          payload = {
            file: bat.file,
            totalLines: bat.totalLines,
            shownLines: `${startLine}-${Math.min(endLine, bat.totalLines)}`,
            content: rawSlice,
          };
        } else if (fnName === 'git_status') {
          traceArgs = 'status --porcelain';
          const st = await getIdeGitStatus(params.workspaceRoot);
          traceFiles = st.changedFiles.slice(0, 10).map((f) => f.path);
          payload = {
            available: st.available,
            branch: st.branch,
            clean: st.clean,
            stagedCount: st.stagedCount,
            changedFiles: st.changedFiles.slice(0, 25),
            recentCommits: st.recentCommits.slice(0, 6),
          };
        } else if (fnName === 'git_diff') {
          const relPath = typeof args.path === 'string' && args.path.trim() ? args.path.trim() : undefined;
          const staged = Boolean(args.staged);
          traceArgs = `${staged ? '--cached ' : ''}${relPath ?? 'ALL'}`;
          const diff = await getIdeGitDiff(params.workspaceRoot, relPath, staged);
          if (relPath) traceFiles = [diff.path];
          payload = {
            path: diff.path,
            staged,
            diff: diff.diff.slice(0, 8000),
          };
        } else if (fnName === 'set_plan') {
          const rawItems = Array.isArray(args.items) ? args.items : [];
          const cleanItems: SessionTodoItem[] = rawItems
            .slice(0, 12)
            .map((it, idx) => {
              const obj = (it ?? {}) as Record<string, unknown>;
              return {
                id: `todo-ai-${Date.now().toString(36)}-${idx}`,
                title: String(obj.title ?? '').trim().slice(0, 120),
                status: 'pending' as const,
                detail: typeof obj.detail === 'string' ? obj.detail.trim().slice(0, 220) : undefined,
              };
            })
            .filter((it) => it.title.length > 0);
          params.onSetTodos(cleanItems);
          traceArgs = `${cleanItems.length} пунктов`;
          payload = { status: 'ok', savedCount: cleanItems.length };
        } else if (fnName === 'propose_edit') {
          if (!canMutate) {
            traceStatus = 'blocked';
            payload = { error: `propose_edit запрещён в режиме ${params.executionMode}/${params.permissionPolicy}` };
          } else {
            const relPath = String(args.path ?? '').trim();
            const searchText = typeof args.searchText === 'string' ? args.searchText : '';
            const replaceText = typeof args.replaceText === 'string' ? args.replaceText : '';
            const title = String(args.title ?? '').trim() || `Правка ${relPath}`;
            traceArgs = `${relPath} — ${title.slice(0, 60)}`;
            const safe = resolveSafeWorkspacePath(params.workspaceRoot, relPath);
            if (!fs.existsSync(safe.abs) || fs.statSync(safe.abs).isDirectory()) {
              throw new Error(`Файл не найден: ${safe.rel}`);
            }
            const orig = fs.readFileSync(safe.abs, 'utf-8');
            const edit = applySurgicalEdit(orig, searchText, replaceText);
            if (!edit.ok) {
              traceStatus = 'error';
              payload = { status: 'error', error: edit.error };
            } else {
              const diff = deltaUnifiedDiff(orig, edit.content, `a/${safe.rel}`, `b/${safe.rel}`);
              const prop = params.onCreateDiffProposal({
                filePath: safe.rel,
                title,
                originalContent: orig,
                proposedContent: edit.content,
                unifiedDiff: diff.unifiedDiff,
                addedLines: diff.addedLines,
                removedLines: diff.removedLines,
              });
              if (prop) createdDiffIds.push(prop.id);
              traceFiles = [safe.rel];
              payload = {
                status: 'ok',
                proposalId: prop?.id ?? null,
                filePath: safe.rel,
                addedLines: diff.addedLines,
                removedLines: diff.removedLines,
                note: 'Патч создан как DiffProposal и ожидает подтверждения оператора.',
              };
            }
          }
        } else if (fnName === 'create_file_proposal') {
          if (!canMutate) {
            traceStatus = 'blocked';
            payload = { error: `create_file_proposal запрещён в режиме ${params.executionMode}/${params.permissionPolicy}` };
          } else {
            const relPath = String(args.path ?? '').trim();
            const content = typeof args.content === 'string' ? args.content : '';
            const title = String(args.title ?? '').trim() || `Новый файл ${relPath}`;
            traceArgs = `${relPath} — ${title.slice(0, 60)}`;
            const safe = resolveSafeWorkspacePath(params.workspaceRoot, relPath);
            if (safe.rel.startsWith('.omni/') || safe.rel.startsWith('.playwright-cli/')) {
              throw new Error(`Служебный путь ${safe.rel} запрещён для создания.`);
            }
            if (fs.existsSync(safe.abs)) {
              traceStatus = 'error';
              payload = {
                status: 'error',
                error: `Файл ${safe.rel} уже существует. Используйте read_file + propose_edit.`,
              };
            } else {
              const diff = buildNewFileUnifiedDiff(safe.rel, content);
              const prop = params.onCreateDiffProposal({
                filePath: safe.rel,
                title,
                originalContent: '',
                proposedContent: content,
                unifiedDiff: diff.unifiedDiff,
                addedLines: diff.addedLines,
                removedLines: 0,
              });
              if (prop) createdDiffIds.push(prop.id);
              traceFiles = [safe.rel];
              payload = {
                status: 'ok',
                proposalId: prop?.id ?? null,
                filePath: safe.rel,
                addedLines: diff.addedLines,
                removedLines: 0,
                note: 'Создан DiffProposal для нового файла. Применится после подтверждения оператора.',
              };
            }
          }
        } else if (fnName === 'run_command') {
          const command = String(args.command ?? '').trim();
          traceArgs = command;
          if (!canMutate) {
            traceStatus = 'blocked';
            payload = { error: `run_command запрещён в режиме ${params.executionMode}/${params.permissionPolicy}` };
          } else {
            const out = await params.onRunSafeCommand(command);
            if (!out.allowed) {
              traceStatus = 'blocked';
              payload = { allowed: false, verdict: out.verdict, reason: out.reason };
            } else {
              traceStatus = out.exitCode === 0 ? 'ok' : 'error';
              payload = {
                allowed: true,
                exitCode: out.exitCode ?? 0,
                stdout: (out.stdout ?? '').slice(0, 3000),
                stderr: (out.stderr ?? '').slice(0, 1500),
              };
            }
          }
        } else if (fnName === 'typecheck') {
          traceArgs = 'tsc --noEmit';
          const tc = await runWorkspaceTypecheck(params.workspaceRoot);
          traceStatus = tc.ok ? 'ok' : 'error';
          payload = {
            ok: tc.ok,
            errorsCount: tc.errorsCount,
            summary: tc.summary,
            diagnostics: tc.diagnostics,
          };
        } else if (fnName === 'test_run') {
          const testPath = typeof args.testPath === 'string' ? args.testPath.trim() : undefined;
          traceArgs = testPath || 'omni_engines.test.ts';
          const tr = await runWorkspaceTests(params.workspaceRoot, testPath);
          traceStatus = tr.ok ? 'ok' : 'error';
          payload = {
            ok: tr.ok,
            exitCode: tr.exitCode,
            summary: tr.summary,
            stdout: tr.stdout.slice(-2000),
            stderr: tr.stderr.slice(0, 800),
          };
        } else if (fnName === 'read_skill') {
          const skillId = String(args.skillId ?? '').trim();
          traceArgs = skillId;
          const sk = readSkillFilesFromDisk(params.workspaceRoot, skillId);
          traceFiles = [`${sk.dirRel}/SKILL.md`];
          payload = {
            dirRel: sk.dirRel,
            content: sk.skillMdContent.slice(0, 2800),
          };
        } else if (fnName === 'call_omni_mcp') {
          const toolName = String(args.toolName ?? '').trim();
          const mcpArgs = parseArgs(args.args);
          const serverHint = typeof args.serverHint === 'string' && args.serverHint.trim() ? args.serverHint.trim() : undefined;
          traceArgs = `${toolName}${serverHint ? ` @ ${serverHint}` : ''}`;
          if (!params.onCallOmniMcp) {
            traceStatus = 'blocked';
            payload = { error: 'Встроенный MCP-раннер недоступен в текущем контексте.' };
          } else if (!toolName) {
            traceStatus = 'error';
            payload = { error: 'Укажите toolName для call_omni_mcp' };
          } else {
            const mcpRes = await params.onCallOmniMcp(toolName, mcpArgs, serverHint);
            traceStatus = mcpRes.status;
            payload = {
              ok: mcpRes.ok,
              toolName,
              output: mcpRes.output.slice(0, 3200),
            };
          }
        } else if (fnName === 'call_external_mcp') {
          const serverId = String(args.serverId ?? '').trim();
          const toolName = String(args.toolName ?? '').trim();
          const mcpArgs = parseArgs(args.args);
          traceArgs = `${serverId}:${toolName}`;
          if (!params.onCallExternalMcp) {
            traceStatus = 'blocked';
            payload = { error: 'Внешние MCP-серверы не подключены в текущем контексте.' };
          } else {
            const mcpRes = await params.onCallExternalMcp(serverId, toolName, mcpArgs);
            traceStatus = mcpRes.status;
            payload = {
              ok: mcpRes.ok,
              serverId,
              toolName,
              output: mcpRes.output.slice(0, 3200),
            };
          }
        } else {
          traceStatus = 'error';
          traceArgs = fnName;
          payload = { error: `Неизвестный инструмент: ${fnName}` };
        }
      } catch (err) {
        traceStatus = 'error';
        payload = { error: (err as Error).message };
      }

      const traceSummary =
        fnName === 'search_code' && Array.isArray(payload.matches)
          ? (payload.matches as Array<{ file: string; line: number; text: string }>)
              .slice(0, 8)
              .map((m) => `${m.file}:${m.line} — ${m.text}`)
              .join('\n') || '(совпадений нет)'
          : fnName === 'list_files' && Array.isArray(payload.files)
            ? (payload.files as Array<{ path: string; bytes: number }>)
                .slice(0, 10)
                .map((f) => `${f.path} (${f.bytes} Б)`)
                .join('\n')
            : fnName === 'read_file' && typeof payload.shownLines === 'string'
              ? `Прочитано ${payload.file} (${payload.shownLines} из ${payload.totalLines} строк)`
              : fnName === 'git_status' && typeof payload.branch === 'string'
                ? `Ветка ${payload.branch} · ${payload.clean ? 'чисто' : `изменено: ${Array.isArray(payload.changedFiles) ? payload.changedFiles.length : 0}, staged: ${payload.stagedCount}`}`
                : fnName === 'propose_edit' && payload.status === 'ok'
                  ? `Создан патч ${payload.proposalId} для ${payload.filePath} (+${payload.addedLines} / -${payload.removedLines})`
                  : fnName === 'create_file_proposal' && payload.status === 'ok'
                    ? `Создан патч нового файла ${payload.proposalId}: ${payload.filePath} (+${payload.addedLines})`
                    : JSON.stringify(payload).slice(0, 900);

      const trace = mkTrace(fnName, traceArgs, traceStatus, Date.now() - tStart, traceSummary, traceFiles);
      toolCalls.push(trace);
      params.onToolStep(trace);

      resultSteps.push({
        type: 'function_result',
        call_id: callId,
        name: fnName,
        result: JSON.stringify(payload),
      });
    }

    turnHistory.push(...resultSteps);
  }

  // Max rounds reached — request a final concise synthesis without tools
  try {
    const finalRes = await ai.interactions.create({
      model: AUTONOMOUS_AGENT_MODEL,
      system_instruction: `${systemInstruction}\nПодведи краткий честный итог на русском по уже выполненным шагам. Не вызывай инструменты.`,
      input: turnHistory as never,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    const txt = (finalRes.output_text ?? '').trim();
    return {
      ok: true,
      reply: txt || `Выполнено ${toolCalls.length} шагов (${roundsUsed} раундов).`,
      toolCalls,
      createdDiffIds,
      roundsUsed,
    };
  } catch (err) {
    return {
      ok: toolCalls.length > 0,
      reply: `Выполнено ${toolCalls.length} вызовов инструментов за ${roundsUsed} раундов (ошибка финальной сводки: ${(err as Error).message}).`,
      toolCalls,
      createdDiffIds,
      roundsUsed,
      error: (err as Error).message,
    };
  }
}

export interface RealAiDiffResult {
  ok: boolean;
  noChanges: boolean;
  filePath: string;
  title: string;
  reason: string;
  originalContent: string;
  proposedContent: string;
  unifiedDiff: string;
  addedLines: number;
  removedLines: number;
  durationMs: number;
  proposal: SessionDiffProposal | null;
  summary: string;
  toolTrace: SessionToolCallTrace;
}

/**
 * Generates a REAL AI-reviewed unified diff proposal for `/diff <file> [instruction]`
 * or `POST /api/ide/ai-review`.
 * Never stamps fake comments — strictly validates a unique surgical edit against disk content.
 */
export async function runRealAiDiffProposal(params: {
  workspaceRoot: string;
  filePath: string;
  instruction: string;
  coder: RemoteCoderKind;
  onCreateDiffProposal?: (input: {
    filePath: string;
    title: string;
    originalContent: string;
    proposedContent: string;
    unifiedDiff: string;
    addedLines: number;
    removedLines: number;
  }) => SessionDiffProposal | null;
}): Promise<RealAiDiffResult> {
  const t0 = Date.now();
  const safe = resolveSafeWorkspacePath(params.workspaceRoot, params.filePath);
  if (!fs.existsSync(safe.abs) || fs.statSync(safe.abs).isDirectory()) {
    throw new Error(`Файл не найден для diff-анализа: ${params.filePath}`);
  }
  const orig = fs.readFileSync(safe.abs, 'utf-8');
  if (!process.env.GEMINI_API_KEY) {
    const durationMs = Date.now() - t0;
    return {
      ok: false,
      noChanges: true,
      filePath: safe.rel,
      title: '',
      reason: 'GEMINI_API_KEY не настроен',
      originalContent: orig,
      proposedContent: orig,
      unifiedDiff: '',
      addedLines: 0,
      removedLines: 0,
      durationMs,
      proposal: null,
      summary: `GEMINI_API_KEY не настроен — AI-ревью для ${safe.rel} недоступно. Отредактируйте файл вручную во вкладке «Diff & Откат».`,
      toolTrace: mkTrace('ai_diff_review', safe.rel, 'blocked', durationMs, 'GEMINI_API_KEY missing', [safe.rel]),
    };
  }

  const ai = getAiClient();
  const truncated = orig.length > 18000 ? orig.slice(0, 18000) : orig;
  const userGoal = params.instruction.trim()
    ? params.instruction.trim()
    : 'Найди одно самое важное реальное улучшение кода, исправление бага, типобезопасности или обработки ошибок и предложи минимальный точечный патч. НЕ добавляй бессмысленные комментарии и НЕ меняй файл ради галочки.';

  const schemaPrompt = [
    `Проанализируй файл "${safe.rel}" и выполни задачу: ${userGoal}`,
    'Верни СТРОГО валидный JSON без markdown-обёртки:',
    '{"noChanges": boolean, "title": "краткий заголовок на русском", "reason": "пояснение 1-2 предложения на русском", "searchText": "точный уникальный фрагмент из файла", "replaceText": "новый фрагмент"}',
    'Если файл уже корректен и улучшать нечего — верни {"noChanges": true, "title": "", "reason": "почему правки не нужны", "searchText": "", "replaceText": ""}.',
    'Содержимое файла:',
    truncated,
  ].join('\n\n');

  try {
    const res = await ai.interactions.create({
      model: AUTONOMOUS_AGENT_MODEL,
      input: schemaPrompt,
      generation_config: { thinking_level: 'low' },
      store: false,
    });
    const raw = (res.output_text ?? '').trim();
    const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as {
      noChanges?: boolean;
      title?: string;
      reason?: string;
      searchText?: string;
      replaceText?: string;
    };

    const durationMs = Date.now() - t0;
    if (parsed.noChanges || !parsed.searchText) {
      const reason = parsed.reason?.trim() || `Модель проверила ${safe.rel} и не нашла критичных правок.`;
      return {
        ok: true,
        noChanges: true,
        filePath: safe.rel,
        title: '',
        reason,
        originalContent: orig,
        proposedContent: orig,
        unifiedDiff: '',
        addedLines: 0,
        removedLines: 0,
        durationMs,
        proposal: null,
        summary: `AI-ревью ${safe.rel} завершено без изменений: ${reason}`,
        toolTrace: mkTrace('ai_diff_review', safe.rel, 'ok', durationMs, reason, [safe.rel]),
      };
    }

    const edit = applySurgicalEdit(orig, parsed.searchText, parsed.replaceText ?? '');
    if (!edit.ok) {
      const msg = `AI предложил правку для ${safe.rel}, но патч не прошёл строгую проверку: ${edit.error}`;
      return {
        ok: false,
        noChanges: true,
        filePath: safe.rel,
        title: (parsed.title ?? '').trim(),
        reason: edit.error ?? msg,
        originalContent: orig,
        proposedContent: orig,
        unifiedDiff: '',
        addedLines: 0,
        removedLines: 0,
        durationMs,
        proposal: null,
        summary: msg,
        toolTrace: mkTrace('ai_diff_review', safe.rel, 'error', durationMs, msg, [safe.rel]),
      };
    }

    const diff = deltaUnifiedDiff(orig, edit.content, `a/${safe.rel}`, `b/${safe.rel}`);
    const title = (parsed.title ?? '').trim() || `AI-правка ${safe.rel}`;
    const reason = (parsed.reason ?? '').trim();
    const proposal = params.onCreateDiffProposal
      ? params.onCreateDiffProposal({
          filePath: safe.rel,
          title,
          originalContent: orig,
          proposedContent: edit.content,
          unifiedDiff: diff.unifiedDiff,
          addedLines: diff.addedLines,
          removedLines: diff.removedLines,
        })
      : null;

    const summary = `AI-ревью ${safe.rel} (${params.coder}): создан реальный Diff-патч «${title}» (+${diff.addedLines} / -${diff.removedLines}).\n${reason}\nОткройте карточку diff ниже или вкладку «Diff & Откат», чтобы применить или отклонить.`;
    return {
      ok: true,
      noChanges: false,
      filePath: safe.rel,
      title,
      reason,
      originalContent: orig,
      proposedContent: edit.content,
      unifiedDiff: diff.unifiedDiff,
      addedLines: diff.addedLines,
      removedLines: diff.removedLines,
      durationMs,
      proposal,
      summary: summary.trim(),
      toolTrace: mkTrace(
        'ai_diff_review',
        safe.rel,
        'ok',
        durationMs,
        `${proposal?.id ?? ''} · ${title} (+${diff.addedLines}/-${diff.removedLines})`,
        [safe.rel],
      ),
    };
  } catch (err) {
    const durationMs = Date.now() - t0;
    const msg = `Ошибка AI-ревью для ${safe.rel}: ${(err as Error).message}`;
    return {
      ok: false,
      noChanges: true,
      filePath: safe.rel,
      title: '',
      reason: (err as Error).message,
      originalContent: orig,
      proposedContent: orig,
      unifiedDiff: '',
      addedLines: 0,
      removedLines: 0,
      durationMs,
      proposal: null,
      summary: msg,
      toolTrace: mkTrace('ai_diff_review', safe.rel, 'error', durationMs, msg, [safe.rel]),
    };
  }
}
