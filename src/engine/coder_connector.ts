import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { blake3Hex, evaluateDestructiveCommand, type PrivacyScope } from './core_engine';
import type { LlmModelEntry, LlmProviderProfile } from './models_and_registry';
import type { RemoteCoderKind } from './remote_agent_bridge';

const ALLOWED_CODER_CONFIG_PATHS = new Set<string>([
  '.mcp.json',
  '.codex/config.toml',
  'opencode.json',
  '.cursor/mcp.json',
  '.gemini/settings.json',
  '.omni/connector.json',
]);

function resolveAllowedCoderConfigPath(workspaceRoot: string, relPath: string): string {
  const normalized = relPath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!ALLOWED_CODER_CONFIG_PATHS.has(normalized)) {
    throw new Error(`Неразрешённый путь конфига кодера: ${relPath}`);
  }
  const rootAbs = path.resolve(workspaceRoot);
  const abs = path.resolve(rootAbs, normalized);
  if (abs !== rootAbs && !abs.startsWith(rootAbs + path.sep)) {
    throw new Error('Path traversal за пределы рабочей папки запрещён');
  }
  return abs;
}

const execFileAsync = promisify(execFile);

export interface DetectedCliBinary {
  id: string;
  label: string;
  bin: string;
  category: 'coder' | 'runtime' | 'local_llm';
  installed: boolean;
  path?: string;
  version?: string;
  coderKind?: RemoteCoderKind;
}

export interface LocalCoderEnvironment {
  platform: string;
  arch: string;
  nodeVersion: string;
  cwd: string;
  scannedAt: string;
  binaries: DetectedCliBinary[];
  installedCodersCount: number;
  ollama: {
    reachable: boolean;
    url: string;
    latencyMs?: number;
    models: string[];
    error?: string;
  };
}

export interface CoderIntegrationBundle {
  coder: RemoteCoderKind;
  label: string;
  description: string;
  configRelPath: string;
  configFormat: 'json' | 'toml';
  configContent: string;
  cliInstallCommand: string;
  cliRunCommand: string;
  mcpHttpUrl: string;
  stdioBridgeOneLiner: string;
  daemonOneLiner: string;
  defaultAgentCmd: string;
  supportsDirectHttpMcp: boolean;
  existsInWorkspace: boolean;
  alreadyConfigured: boolean;
  omniRouteBaseUrl?: string;
  omniRouteEnvSnippet?: string;
}

export interface WriteCoderConfigResult {
  ok: true;
  coder: RemoteCoderKind;
  relPath: string;
  bytes: number;
  merged: boolean;
  blake3: string;
}

export interface ProviderProbeResult {
  ok: boolean;
  providerId: string;
  providerName: string;
  format: string;
  url: string;
  statusCode?: number;
  latencyMs: number;
  hasApiKey: boolean;
  discoveredModels: string[];
  error?: string;
}

export interface ResolvedProviderTarget {
  provider: LlmProviderProfile;
  modelId: string;
  apiKey: string;
  hasKeyOrLocal: boolean;
  endpointUrl: string;
}

const CLI_PROBES: Array<{
  id: string;
  label: string;
  bin: string;
  versionArgs: string[];
  category: 'coder' | 'runtime' | 'local_llm';
  coderKind?: RemoteCoderKind;
}> = [
  { id: 'claude', label: 'Claude Code CLI', bin: 'claude', versionArgs: ['--version'], category: 'coder', coderKind: 'claude_code' },
  { id: 'codex', label: 'OpenAI Codex CLI', bin: 'codex', versionArgs: ['--version'], category: 'coder', coderKind: 'codex' },
  { id: 'opencode', label: 'OpenCode CLI', bin: 'opencode', versionArgs: ['--version'], category: 'coder', coderKind: 'opencode' },
  { id: 'gemini', label: 'Gemini CLI / Antigravity', bin: 'gemini', versionArgs: ['--version'], category: 'coder', coderKind: 'antigravity' },
  { id: 'cursor', label: 'Cursor Agent CLI', bin: 'cursor', versionArgs: ['--version'], category: 'coder', coderKind: 'cursor' },
  { id: 'aider', label: 'Aider CLI', bin: 'aider', versionArgs: ['--version'], category: 'coder' },
  { id: 'ollama', label: 'Ollama Local LLM', bin: 'ollama', versionArgs: ['--version'], category: 'local_llm' },
  { id: 'node', label: 'Node.js', bin: 'node', versionArgs: ['-v'], category: 'runtime' },
  { id: 'git', label: 'Git', bin: 'git', versionArgs: ['--version'], category: 'runtime' },
  { id: 'python3', label: 'Python 3', bin: 'python3', versionArgs: ['--version'], category: 'runtime' },
  { id: 'cargo', label: 'Rust Cargo', bin: 'cargo', versionArgs: ['--version'], category: 'runtime' },
];

async function probeBinary(spec: (typeof CLI_PROBES)[number]): Promise<DetectedCliBinary> {
  try {
    const whichCmd = process.platform === 'win32' ? 'where' : 'which';
    const { stdout: pathOut } = await execFileAsync(whichCmd, [spec.bin], { timeout: 1500 });
    const binPath = pathOut.split(/\r?\n/).map((l) => l.trim()).find(Boolean);
    if (!binPath) {
      return { id: spec.id, label: spec.label, bin: spec.bin, category: spec.category, coderKind: spec.coderKind, installed: false };
    }
    let version: string | undefined;
    try {
      const { stdout: verOut, stderr: verErr } = await execFileAsync(spec.bin, spec.versionArgs, { timeout: 2000 });
      const raw = (verOut || verErr || '').split(/\r?\n/).map((l) => l.trim()).find(Boolean);
      if (raw) version = raw.slice(0, 80);
    } catch {
      version = undefined;
    }
    return {
      id: spec.id,
      label: spec.label,
      bin: spec.bin,
      category: spec.category,
      coderKind: spec.coderKind,
      installed: true,
      path: binPath,
      version,
    };
  } catch {
    return { id: spec.id, label: spec.label, bin: spec.bin, category: spec.category, coderKind: spec.coderKind, installed: false };
  }
}

export async function probeLocalOllama(baseUrl = 'http://127.0.0.1:11434'): Promise<LocalCoderEnvironment['ollama']> {
  const cleanUrl = baseUrl.replace(/\/+$/, '');
  const t0 = Date.now();
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 800);
    const resp = await fetch(`${cleanUrl}/api/tags`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!resp.ok) {
      return { reachable: false, url: cleanUrl, latencyMs: Date.now() - t0, models: [], error: `HTTP ${resp.status}` };
    }
    const json = (await resp.json()) as { models?: Array<{ name?: string; model?: string }> };
    const models = (json.models ?? [])
      .map((m) => String(m.name || m.model || '').trim())
      .filter(Boolean)
      .slice(0, 30);
    return { reachable: true, url: cleanUrl, latencyMs: Date.now() - t0, models };
  } catch (err) {
    return {
      reachable: false,
      url: cleanUrl,
      latencyMs: Date.now() - t0,
      models: [],
      error: (err as Error).name === 'AbortError' ? 'timeout (800ms)' : (err as Error).message,
    };
  }
}

export async function detectLocalCoderEnvironment(workspaceRoot: string): Promise<LocalCoderEnvironment> {
  const [binaries, ollama] = await Promise.all([
    Promise.all(CLI_PROBES.map((spec) => probeBinary(spec))),
    probeLocalOllama(process.env.OLLAMA_HOST || 'http://127.0.0.1:11434'),
  ]);
  const installedCodersCount = binaries.filter((b) => b.category === 'coder' && b.installed).length;
  return {
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.version,
    cwd: workspaceRoot,
    scannedAt: new Date().toISOString(),
    binaries,
    installedCodersCount,
    ollama,
  };
}

export function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function buildCoderIntegrationBundle(params: {
  coder: RemoteCoderKind;
  baseUrl: string;
  workspaceRoot: string;
  provider?: LlmProviderProfile | null;
  modelId?: string;
  useOmniRoute?: boolean;
  omniRouteCombo?: string;
}): CoderIntegrationBundle {
  const cleanBase = normalizeBaseUrl(params.baseUrl || 'http://localhost:3000');
  const mcpHttpUrl = `${cleanBase}/api/mcp/rpc`;
  const omniRouteBaseUrl = `${cleanBase}/api/omniroute/v1`;
  const omniRouteCombo = (params.omniRouteCombo || 'omniroute/auto').trim();
  const useOmniRoute = Boolean(params.useOmniRoute || params.provider?.id === 'prov-omniroute' || (params.modelId || '').startsWith('omniroute/'));
  const bridgeScriptUrl = `${cleanBase}/api/coders/mcp-bridge-script`;
  const stdioBridgeOneLiner = `curl -fsSL "${bridgeScriptUrl}" -o omni-mcp-stdio-bridge.mjs && node omni-mcp-stdio-bridge.mjs`;
  const daemonOneLiner = `curl -fsSL "${cleanBase}/api/remote/daemon-script?coder=${params.coder}" -o omni-remote-agent-daemon.mjs && node omni-remote-agent-daemon.mjs`;

  const providerUrl = useOmniRoute
    ? omniRouteBaseUrl
    : params.provider?.baseUrl
      ? normalizeBaseUrl(params.provider.baseUrl)
      : omniRouteBaseUrl;
  const modelId = useOmniRoute && !(params.modelId || '').startsWith('omniroute/')
    ? omniRouteCombo
    : params.modelId || 'omniroute/auto';
  const omniRouteEnvSnippet = [
    `export OPENAI_BASE_URL="${omniRouteBaseUrl}"`,
    `export OPENAI_API_KEY="omniroute-local"`,
    `export ANTHROPIC_BASE_URL="${cleanBase}/api/omniroute"`,
    `export OMNIROUTE_COMBO="${omniRouteCombo}"`,
  ].join('\n');

  let label = 'Claude Code';
  let description = 'Нативный HTTP MCP-сервер (.mcp.json) и удалённый мост CLI для claude -p.';
  let configRelPath = '.mcp.json';
  let configFormat: 'json' | 'toml' = 'json';
  let configContent = '';
  let cliInstallCommand = `claude mcp add --transport http omniagents "${mcpHttpUrl}"`;
  let cliRunCommand = `claude -p "Проверь архитектуру проекта через omni_rg_search"`;
  let defaultAgentCmd = 'claude -p';
  let supportsDirectHttpMcp = true;

  switch (params.coder) {
    case 'claude_code': {
      label = 'Claude Code';
      description = 'Нативный HTTP MCP-сервер (.mcp.json) + мост CLI claude -p через /ws/remote.';
      configRelPath = '.mcp.json';
      configFormat = 'json';
      configContent = JSON.stringify(
        {
          mcpServers: {
            omniagents: {
              type: 'http',
              url: mcpHttpUrl,
            },
          },
          ...(useOmniRoute
            ? {
                omniroute: {
                  baseUrl: omniRouteBaseUrl,
                  combo: omniRouteCombo,
                  env: {
                    ANTHROPIC_BASE_URL: `${cleanBase}/api/omniroute`,
                    OPENAI_BASE_URL: omniRouteBaseUrl,
                    OMNIROUTE_COMBO: omniRouteCombo,
                  },
                },
              }
            : {}),
        },
        null,
        2,
      );
      cliInstallCommand = `claude mcp add --transport http omniagents "${mcpHttpUrl}"`;
      cliRunCommand = useOmniRoute
        ? `OPENAI_BASE_URL="${omniRouteBaseUrl}" claude -p "Проверь проект через инструменты omniagents MCP"`
        : 'claude -p "Проверь проект через инструменты omniagents MCP"';
      defaultAgentCmd = 'claude -p';
      break;
    }
    case 'codex': {
      label = 'Codex CLI';
      description = 'Конфигурация OpenAI Codex (.codex/config.toml) с HTTP MCP и запуском codex exec.';
      configRelPath = '.codex/config.toml';
      configFormat = 'toml';
      configContent = [
        '# OmniAgents OS · MCP Connector for OpenAI Codex CLI',
        ...(useOmniRoute
          ? [
              `model = "${modelId}"`,
              'model_provider = "omniroute"',
              '',
              '[model_providers.omniroute]',
              'name = "OmniRoute Universal Gateway"',
              `base_url = "${omniRouteBaseUrl}"`,
              'env_key = "OMNIROUTE_API_KEY"',
              'wire_api = "chat"',
              '',
            ]
          : []),
        '[mcp_servers.omniagents]',
        `url = "${mcpHttpUrl}"`,
        'startup_timeout_sec = 15',
        'tool_timeout_sec = 60',
        '',
        '[mcp_servers.omniagents_stdio]',
        'command = "node"',
        'args = ["omni-mcp-stdio-bridge.mjs"]',
        `env = { OMNI_MCP_URL = "${mcpHttpUrl}" }`,
      ].join('\n');
      cliInstallCommand = `codex mcp add omniagents --url "${mcpHttpUrl}"`;
      cliRunCommand = useOmniRoute
        ? `OPENAI_BASE_URL="${omniRouteBaseUrl}" codex exec -m "${modelId}" "Проверь репозиторий через omniagents MCP"`
        : 'codex exec "Проверь репозиторий через omniagents MCP"';
      defaultAgentCmd = 'codex exec';
      break;
    }
    case 'opencode': {
      label = 'OpenCode';
      description = 'Конфигурация opencode.json с удалённым MCP и провайдером OpenAI-compatible.';
      configRelPath = 'opencode.json';
      configFormat = 'json';
      const activeProvName = useOmniRoute ? 'OmniRoute Universal AI Gateway' : params.provider?.name;
      configContent = JSON.stringify(
        {
          $schema: 'https://opencode.ai/config.json',
          mcp: {
            omniagents: {
              type: 'remote',
              url: mcpHttpUrl,
              enabled: true,
            },
          },
          provider:
            useOmniRoute || params.provider
              ? {
                  omniagents: {
                    npm: '@ai-sdk/openai-compatible',
                    name: activeProvName ?? 'OmniRoute',
                    options: {
                      baseURL: providerUrl,
                    },
                    models: {
                      [modelId]: { name: modelId },
                    },
                  },
                }
              : undefined,
        },
        null,
        2,
      );
      cliInstallCommand = `opencode mcp list && curl -fsSL "${bridgeScriptUrl}" -o omni-mcp-stdio-bridge.mjs`;
      cliRunCommand = useOmniRoute
        ? `OPENAI_BASE_URL="${omniRouteBaseUrl}" opencode run "Проведи аудит через omniagents MCP"`
        : 'opencode run "Проведи аудит через omniagents MCP"';
      defaultAgentCmd = 'opencode run';
      break;
    }
    case 'cursor': {
      label = 'Cursor';
      description = 'Прямое подключение Cursor IDE/Agent (.cursor/mcp.json) к Streamable HTTP MCP.';
      configRelPath = '.cursor/mcp.json';
      configFormat = 'json';
      configContent = JSON.stringify(
        {
          mcpServers: {
            omniagents: {
              url: mcpHttpUrl,
            },
          },
          ...(useOmniRoute
            ? {
                omniroute: {
                  openaiBaseUrl: omniRouteBaseUrl,
                  model: omniRouteCombo,
                },
              }
            : {}),
        },
        null,
        2,
      );
      cliInstallCommand = `mkdir -p .cursor && curl -fsSL "${cleanBase}/api/coders/config?coder=cursor&raw=1" -o .cursor/mcp.json`;
      cliRunCommand = 'cursor agent "Используй omniagents MCP для поиска по проекту"';
      defaultAgentCmd = 'cursor agent';
      break;
    }
    case 'antigravity': {
      label = 'Antigravity / Gemini CLI';
      description = 'Конфигурация .gemini/settings.json с MCP-сервером и подключением через gemini -p.';
      configRelPath = '.gemini/settings.json';
      configFormat = 'json';
      configContent = JSON.stringify(
        {
          mcpServers: {
            omniagents: {
              httpUrl: mcpHttpUrl,
              trust: true,
              timeout: 30000,
            },
          },
          ...(useOmniRoute
            ? {
                omniroute: {
                  baseUrl: omniRouteBaseUrl,
                  combo: omniRouteCombo,
                },
              }
            : {}),
        },
        null,
        2,
      );
      cliInstallCommand = `gemini mcp add --transport http omniagents "${mcpHttpUrl}"`;
      cliRunCommand = 'gemini -p "Проанализируй проект с инструментами omniagents MCP"';
      defaultAgentCmd = 'gemini -p';
      break;
    }
    case 'omnicoder': {
      label = 'OmniCoder';
      description = 'Профиль подключения OmniCoder (.omni/connector.json): MCP, WS-мост и выбранный LLM-провайдер.';
      configRelPath = '.omni/connector.json';
      configFormat = 'json';
      configContent = JSON.stringify(
        {
          version: '8.3',
          coder: 'omnicoder',
          mcp: {
            transport: 'streamable-http',
            url: mcpHttpUrl,
            stdioBridge: 'omni-mcp-stdio-bridge.mjs',
          },
          bridge: {
            wsUrl: cleanBase.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:') + '/ws/remote',
            daemonScript: `${cleanBase}/api/remote/daemon-script?coder=omnicoder`,
          },
          omniroute: {
            enabled: useOmniRoute,
            baseUrl: omniRouteBaseUrl,
            combo: omniRouteCombo,
          },
          provider: useOmniRoute
            ? {
                id: 'prov-omniroute',
                name: 'OmniRoute Universal AI Gateway',
                format: 'openai_chat',
                baseUrl: omniRouteBaseUrl,
                modelId: omniRouteCombo,
              }
            : params.provider
              ? {
                  id: params.provider.id,
                  name: params.provider.name,
                  format: params.provider.format,
                  baseUrl: providerUrl,
                  modelId,
                }
              : null,
        },
        null,
        2,
      );
      cliInstallCommand = daemonOneLiner;
      cliRunCommand = 'node omni-remote-agent-daemon.mjs';
      defaultAgentCmd = 'echo "[omnicoder-connected]"';
      supportsDirectHttpMcp = true;
      break;
    }
  }

  let existsInWorkspace = false;
  let alreadyConfigured = false;
  try {
    const absPath = resolveAllowedCoderConfigPath(params.workspaceRoot, configRelPath);
    if (fs.existsSync(absPath)) {
      existsInWorkspace = true;
      const raw = fs.readFileSync(absPath, 'utf-8');
      alreadyConfigured = raw.includes('omniagents') || raw.includes('/api/mcp/rpc');
    }
  } catch {
    existsInWorkspace = false;
  }

  return {
    coder: params.coder,
    label,
    description,
    configRelPath,
    configFormat,
    configContent,
    cliInstallCommand,
    cliRunCommand,
    mcpHttpUrl,
    stdioBridgeOneLiner,
    daemonOneLiner,
    defaultAgentCmd,
    supportsDirectHttpMcp,
    existsInWorkspace,
    alreadyConfigured,
    omniRouteBaseUrl,
    omniRouteEnvSnippet,
  };
}

function mergeJsonObjects(existing: Record<string, unknown>, incoming: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...existing };
  for (const [key, val] of Object.entries(incoming)) {
    if (
      val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      out[key] &&
      typeof out[key] === 'object' &&
      !Array.isArray(out[key])
    ) {
      out[key] = mergeJsonObjects(
        out[key] as Record<string, unknown>,
        val as Record<string, unknown>,
      );
    } else if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

/**
 * Writes a coder integration config safely inside workspaceRoot.
 * Merges into existing JSON configs so other user MCP servers are never wiped out.
 */
export function writeCoderConfigToWorkspace(
  workspaceRoot: string,
  bundle: CoderIntegrationBundle,
): WriteCoderConfigResult {
  const absTarget = resolveAllowedCoderConfigPath(workspaceRoot, bundle.configRelPath);
  fs.mkdirSync(path.dirname(absTarget), { recursive: true });

  let finalContent = bundle.configContent;
  let merged = false;

  if (bundle.configFormat === 'json' && fs.existsSync(absTarget)) {
    try {
      const existingObj = JSON.parse(fs.readFileSync(absTarget, 'utf-8')) as Record<string, unknown>;
      const incomingObj = JSON.parse(bundle.configContent) as Record<string, unknown>;
      if (existingObj && typeof existingObj === 'object' && !Array.isArray(existingObj)) {
        finalContent = JSON.stringify(mergeJsonObjects(existingObj, incomingObj), null, 2) + '\n';
        merged = true;
      }
    } catch {
      merged = false;
    }
  } else if (bundle.configFormat === 'toml' && fs.existsSync(absTarget)) {
    const existingToml = fs.readFileSync(absTarget, 'utf-8');
    if (!existingToml.includes('[mcp_servers.omniagents]')) {
      finalContent = `${existingToml.trimEnd()}\n\n${bundle.configContent}\n`;
      merged = true;
    } else {
      const cleaned = existingToml.replace(/\[mcp_servers\.omniagents(?:_stdio)?\][\s\S]*?(?=\n\[|$)/g, '').trimEnd();
      finalContent = `${cleaned ? `${cleaned}\n\n` : ''}${bundle.configContent}\n`;
      merged = true;
    }
  } else {
    finalContent = finalContent.endsWith('\n') ? finalContent : `${finalContent}\n`;
  }

  fs.writeFileSync(absTarget, finalContent, 'utf-8');
  return {
    ok: true,
    coder: bundle.coder,
    relPath: bundle.configRelPath,
    bytes: Buffer.byteLength(finalContent, 'utf-8'),
    merged,
    blake3: blake3Hex(finalContent),
  };
}

/**
 * Generates a zero-dependency Node.js stdio-to-HTTP JSON-RPC 2.0 MCP bridge.
 * Lets any MCP client that only supports stdio (or prefers local process spawning)
 * call this server's live /api/mcp/rpc endpoint directly.
 */
export function generateMcpStdioBridgeScript(mcpHttpUrl: string): string {
  const cleanUrl = mcpHttpUrl.trim();
  return `#!/usr/bin/env node
/**
 * OmniAgents OS · Zero-Dependency MCP Stdio <-> Streamable HTTP Bridge
 * Connects stdio-only MCP clients (Claude Desktop, Codex, OpenCode, Cursor, Zed)
 * directly to ${cleanUrl}
 *
 * Usage:
 *   node omni-mcp-stdio-bridge.mjs
 *   OMNI_MCP_URL="${cleanUrl}" node omni-mcp-stdio-bridge.mjs
 */
import readline from 'node:readline';

const MCP_URL = process.env.OMNI_MCP_URL || ${JSON.stringify(cleanUrl)};
const BEARER = process.env.OMNI_MCP_TOKEN || '';
let sessionId = '';

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    process.stdout.write(JSON.stringify({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Invalid JSON: ' + err.message },
    }) + '\\n');
    return;
  }

  const headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
  };
  if (sessionId) headers['Mcp-Session-Id'] = sessionId;
  if (BEARER) headers['Authorization'] = 'Bearer ' + BEARER;

  try {
    const resp = await fetch(MCP_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(parsed),
    });
    const nextSid = resp.headers.get('mcp-session-id');
    if (nextSid) sessionId = nextSid;

    if (resp.status === 202 || parsed.id === undefined) {
      return;
    }
    const text = await resp.text();
    if (text.trim()) {
      process.stdout.write(text.trim() + '\\n');
    }
  } catch (err) {
    if (parsed.id !== undefined) {
      process.stdout.write(JSON.stringify({
        jsonrpc: '2.0',
        id: parsed.id,
        error: { code: -32000, message: 'Bridge fetch error: ' + err.message },
      }) + '\\n');
    }
  }
});
`;
}

export function resolveSessionProviderTarget(params: {
  providers: LlmProviderProfile[];
  models: LlmModelEntry[];
  preferredProviderId?: string;
  sessionModelId?: string;
  env?: NodeJS.ProcessEnv;
}): ResolvedProviderTarget | null {
  const env = params.env ?? process.env;
  const enabledProviders = params.providers.filter((p) => p.enabled);
  if (enabledProviders.length === 0) return null;

  let provider: LlmProviderProfile | undefined;
  let modelId = (params.sessionModelId || '').trim();

  if (params.preferredProviderId) {
    provider = enabledProviders.find((p) => p.id === params.preferredProviderId);
  }

  if (!provider && modelId) {
    const lowerModel = modelId.toLowerCase();
    const modelEntry = params.models.find(
      (m) =>
        m.id === modelId ||
        m.modelId === modelId ||
        m.modelId.toLowerCase() === lowerModel ||
        m.antigravityAlias === modelId,
    );
    if (modelEntry) {
      provider = enabledProviders.find((p) => p.id === modelEntry.providerId);
      modelId = modelEntry.modelId || modelId;
    }
  }

  if (!provider) {
    return null;
  }

  const matchedModel = params.models.find(
    (m) =>
      m.providerId === provider!.id &&
      (m.id === modelId || m.modelId === modelId || m.antigravityAlias === modelId),
  );
  if (matchedModel?.modelId) {
    modelId = matchedModel.modelId;
  } else if (!modelId) {
    const firstForProv = params.models.find((m) => m.providerId === provider!.id && m.enabled);
    modelId = firstForProv?.modelId || 'gpt-4o-mini';
  }

  const apiKey = provider.envKey ? String(env[provider.envKey] || '').trim() : '';
  const hasKeyOrLocal = provider.isLocal || Boolean(apiKey);
  const base = normalizeBaseUrl(provider.baseUrl);
  const endpointUrl =
    provider.format === 'ollama_chat'
      ? `${base.replace(/\/v1$/i, '')}/api/chat`
      : provider.format === 'anthropic_messages'
        ? `${base}/messages`
        : `${base}/chat/completions`;

  return { provider, modelId, apiKey, hasKeyOrLocal, endpointUrl };
}

export function buildOpenAiChatPayload(params: {
  modelId: string;
  systemPrompt: string;
  recentHistory: Array<{ role: 'user' | 'agent'; content: string }>;
  userPrompt: string;
  temperature?: number;
  maxTokens?: number;
}): Record<string, unknown> {
  const messages: Array<{ role: string; content: string }> = [
    { role: 'system', content: params.systemPrompt },
    ...params.recentHistory.slice(-6).map((h) => ({
      role: h.role === 'user' ? 'user' : 'assistant',
      content: h.content,
    })),
    { role: 'user', content: params.userPrompt },
  ];
  return {
    model: params.modelId,
    messages,
    temperature: params.temperature ?? 0.2,
    max_tokens: params.maxTokens ?? 1400,
    stream: false,
  };
}

export function extractOpenAiAssistantTurn(json: unknown): {
  content: string;
  model?: string;
  promptTokens?: number;
  completionTokens?: number;
} {
  const obj = (json ?? {}) as {
    model?: string;
    message?: { content?: string };
    choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
    content?: Array<{ type?: string; text?: string }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    prompt_eval_count?: number;
    eval_count?: number;
  };

  let text = '';
  const choiceContent = obj.choices?.[0]?.message?.content;
  if (typeof choiceContent === 'string') {
    text = choiceContent;
  } else if (Array.isArray(choiceContent)) {
    text = choiceContent.map((p) => p.text || '').join('\n');
  } else if (typeof obj.message?.content === 'string') {
    text = obj.message.content;
  } else if (Array.isArray(obj.content)) {
    text = obj.content.map((p) => p.text || '').join('\n');
  }

  return {
    content: text.trim(),
    model: obj.model,
    promptTokens: obj.usage?.prompt_tokens ?? obj.prompt_eval_count,
    completionTokens: obj.usage?.completion_tokens ?? obj.eval_count,
  };
}

export async function probeProviderEndpoint(provider: LlmProviderProfile): Promise<ProviderProbeResult> {
  const t0 = Date.now();
  const base = normalizeBaseUrl(provider.baseUrl);
  const hasApiKey = Boolean(provider.envKey && String(process.env[provider.envKey] || '').trim());
  const probeUrl =
    provider.format === 'ollama_chat'
      ? `${base.replace(/\/v1$/i, '')}/api/tags`
      : provider.format === 'gemini_native'
        ? `${base}/models`
        : `${base}/models`;

  const headers: Record<string, string> = { Accept: 'application/json' };
  const key = provider.envKey ? String(process.env[provider.envKey] || '').trim() : '';
  if (key) {
    if (provider.format === 'anthropic_messages') {
      headers['x-api-key'] = key;
      headers['anthropic-version'] = '2023-06-01';
    } else if (provider.format === 'gemini_native') {
      headers['x-goog-api-key'] = key;
    } else {
      headers['Authorization'] = `Bearer ${key}`;
    }
  }

  if (!provider.isLocal && !key) {
    return {
      ok: false,
      providerId: provider.id,
      providerName: provider.name,
      format: provider.format,
      url: probeUrl,
      latencyMs: Date.now() - t0,
      hasApiKey: false,
      discoveredModels: [],
      error: `Не задан ключ окружения ${provider.envKey || '(envKey)'}`,
    };
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const resp = await fetch(probeUrl, { method: 'GET', headers, signal: ctrl.signal });
    clearTimeout(timer);
    const latencyMs = Date.now() - t0;
    if (!resp.ok) {
      return {
        ok: false,
        providerId: provider.id,
        providerName: provider.name,
        format: provider.format,
        url: probeUrl,
        statusCode: resp.status,
        latencyMs,
        hasApiKey,
        discoveredModels: [],
        error: `HTTP ${resp.status} от ${provider.name}`,
      };
    }
    const json = (await resp.json()) as {
      data?: Array<{ id?: string }>;
      models?: Array<{ name?: string; id?: string }>;
    };
    const discoveredModels = [
      ...(json.data ?? []).map((m) => String(m.id || '').trim()),
      ...(json.models ?? []).map((m) => String(m.name || m.id || '').trim()),
    ]
      .filter(Boolean)
      .slice(0, 25);

    return {
      ok: true,
      providerId: provider.id,
      providerName: provider.name,
      format: provider.format,
      url: probeUrl,
      statusCode: resp.status,
      latencyMs,
      hasApiKey,
      discoveredModels,
    };
  } catch (err) {
    return {
      ok: false,
      providerId: provider.id,
      providerName: provider.name,
      format: provider.format,
      url: probeUrl,
      latencyMs: Date.now() - t0,
      hasApiKey,
      discoveredModels: [],
      error: (err as Error).name === 'AbortError' ? 'timeout (3.5s)' : (err as Error).message,
    };
  }
}

export async function executeProviderAgentTurn(params: {
  target: ResolvedProviderTarget;
  privacyScope: PrivacyScope;
  coder: RemoteCoderKind;
  executionMode: string;
  customRules?: string;
  attachedSnippets: string[];
  recentHistory: Array<{ role: 'user' | 'agent'; content: string }>;
  userPrompt: string;
}): Promise<{
  ok: boolean;
  reply: string;
  durationMs: number;
  modelUsed: string;
  tokensUsed?: number;
  error?: string;
}> {
  const t0 = Date.now();
  const { target } = params;

  if (!target.provider.isLocal && params.privacyScope !== 'STANDARD_CLOUD_ALLOWED') {
    return {
      ok: false,
      reply: '',
      durationMs: Date.now() - t0,
      modelUsed: target.modelId,
      error: `PrivacyGate (${params.privacyScope}) блокирует внешний провайдер ${target.provider.name}`,
    };
  }

  if (!target.hasKeyOrLocal) {
    return {
      ok: false,
      reply: '',
      durationMs: Date.now() - t0,
      modelUsed: target.modelId,
      error: `Для ${target.provider.name} не задана переменная окружения ${target.provider.envKey}`,
    };
  }

  const systemParts = [
    `Ты инженерный агент OmniAgents OS (профиль: ${params.coder}, режим: ${params.executionMode}). Отвечай чётко на русском языке.`,
    params.customRules?.trim() ? `Системные правила сессии:\n${params.customRules.trim()}` : '',
    params.attachedSnippets.length > 0
      ? `Прикреплённые файлы проекта (@context):\n${params.attachedSnippets.join('\n\n')}`
      : '',
  ].filter(Boolean);

  const systemPrompt = systemParts.join('\n\n');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };

  let body: Record<string, unknown>;
  if (target.provider.format === 'anthropic_messages') {
    headers['x-api-key'] = target.apiKey;
    headers['anthropic-version'] = '2023-06-01';
    body = {
      model: target.modelId,
      max_tokens: 1400,
      system: systemPrompt,
      messages: [
        ...params.recentHistory.slice(-6).map((h) => ({
          role: h.role === 'user' ? 'user' : 'assistant',
          content: h.content,
        })),
        { role: 'user', content: params.userPrompt },
      ],
    };
  } else {
    if (target.apiKey) headers['Authorization'] = `Bearer ${target.apiKey}`;
    body = buildOpenAiChatPayload({
      modelId: target.modelId,
      systemPrompt,
      recentHistory: params.recentHistory,
      userPrompt: params.userPrompt,
    });
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 35000);
    const resp = await fetch(target.endpointUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    const durationMs = Date.now() - t0;
    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      return {
        ok: false,
        reply: '',
        durationMs,
        modelUsed: target.modelId,
        error: `${target.provider.name} HTTP ${resp.status}: ${errBody.slice(0, 220)}`,
      };
    }
    const json = await resp.json();
    const parsed = extractOpenAiAssistantTurn(json);
    if (!parsed.content) {
      return {
        ok: false,
        reply: '',
        durationMs,
        modelUsed: parsed.model || target.modelId,
        error: `${target.provider.name} вернул пустой ответ`,
      };
    }
    const tokensUsed =
      typeof parsed.promptTokens === 'number' || typeof parsed.completionTokens === 'number'
        ? (parsed.promptTokens ?? 0) + (parsed.completionTokens ?? 0)
        : undefined;
    return {
      ok: true,
      reply: parsed.content,
      durationMs,
      modelUsed: parsed.model || target.modelId,
      tokensUsed,
    };
  } catch (err) {
    return {
      ok: false,
      reply: '',
      durationMs: Date.now() - t0,
      modelUsed: target.modelId,
      error: (err as Error).name === 'AbortError' ? `Таймаут ответа от ${target.provider.name}` : (err as Error).message,
    };
  }
}

export interface ProviderToolStepTrace {
  tool: string;
  argsSummary: string;
  status: 'ok' | 'error' | 'blocked';
  durationMs: number;
  output: string;
  files?: string[];
}

export const CUSTOM_AGENT_OPENAI_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'list_files',
      description: 'Найти файлы в проекте по маске или расширению (fd).',
      parameters: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'Часть имени или пути' },
          ext: { type: 'string', description: 'Расширение без точки, напр. ts' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_file',
      description: 'Прочитать строки файла проекта с номерами строк.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Относительный путь к файлу' },
          startLine: { type: 'number' },
          endLine: { type: 'number' },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_code',
      description: 'Выполнить текстовый/regex поиск по коду репозитория (ripgrep).',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          subDir: { type: 'string' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'git_status',
      description: 'Получить текущую ветку и статус изменений git.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'git_diff',
      description: 'Прочитать реальный git diff (staged или unstaged) по репозиторию или конкретному файлу.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          staged: { type: 'boolean' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'typecheck',
      description: 'Запустить проверку типов TypeScript (tsc --noEmit) по всему проекту.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'test_run',
      description: 'Запустить автотесты проекта (tsx --test) для проверки изменений.',
      parameters: {
        type: 'object',
        properties: {
          testPath: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_skill',
      description: 'Прочитать реальный SKILL.md навык с диска по id или ключевому слову.',
      parameters: {
        type: 'object',
        properties: {
          skillId: { type: 'string' },
        },
        required: ['skillId'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'call_omni_mcp',
      description:
        'Вызвать один из 37 встроенных MCP-инструментов ядра OmniAgents OS (omni_ast_skeleton, omni_ast_grep, omni_rg_search, omni_gitleaks_scan, omni_dcg_evaluate, omni_d2_render, omni_openresearch, omni_discover_tools, omni_3d_inspect, omni_allsports_biomechanics_audit).',
      parameters: {
        type: 'object',
        properties: {
          toolName: { type: 'string', description: 'Имя встроенного MCP-инструмента, напр. omni_ast_skeleton' },
          args: { type: 'object', description: 'JSON-аргументы инструмента' },
          serverHint: { type: 'string', description: 'Необязательный ID MCP-сервера' },
        },
        required: ['toolName'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'call_external_mcp',
      description: 'Вызвать инструмент подключённого внешнего Streamable HTTP MCP-сервера.',
      parameters: {
        type: 'object',
        properties: {
          serverId: { type: 'string', description: 'ID или имя подключённого внешнего MCP-сервера.' },
          toolName: { type: 'string', description: 'Имя инструмента на этом MCP-сервере.' },
          args: { type: 'object', description: 'JSON-аргументы инструмента.' },
        },
        required: ['serverId', 'toolName'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_plan',
      description: 'Обновить интерактивный план (todos) в сессии агента.',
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
  },
  {
    type: 'function',
    function: {
      name: 'propose_edit',
      description: 'Предложить безопасную точечную правку существующего файла через DiffProposal (с unified diff и откатом).',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          oldText: { type: 'string' },
          newText: { type: 'string' },
          summary: { type: 'string' },
        },
        required: ['path', 'oldText', 'newText'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_file_proposal',
      description: 'Предложить создание нового файла через DiffProposal (с проверкой отсутствия файла и откатом).',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string' },
          content: { type: 'string' },
          summary: { type: 'string' },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_command',
      description: 'Выполнить безопасную shell-команду через DCG Guard.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string' },
        },
        required: ['command'],
      },
    },
  },
] as const;

interface RawToolCall {
  id?: string;
  function?: {
    name?: string;
    arguments?: string | Record<string, unknown>;
  };
}

function parseToolArgs(raw: string | Record<string, unknown> | undefined): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Multi-round autonomous tool-calling loop for OpenAI-compatible & Ollama /api/chat providers.
 * Executes real workspace tools supplied via `executeTool`, streams step traces, and cleanly
 * falls back to a single text completion if the provider rejects the `tools` parameter.
 */
export async function runProviderAutonomousLoop(params: {
  target: ResolvedProviderTarget;
  privacyScope: PrivacyScope;
  coder: RemoteCoderKind;
  executionMode: string;
  permissionPolicy: string;
  reasoningEffort: string;
  customRules?: string;
  pinnedSkillGuides?: Array<{ id: string; title: string; content: string }>;
  externalMcpSummaries?: Array<{ id: string; url: string; tools: string[] }>;
  attachedSnippets: string[];
  recentHistory: Array<{ role: 'user' | 'agent'; content: string }>;
  userPrompt: string;
  maxRounds?: number;
  isCancelled?: () => boolean;
  executeTool: (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<{ ok: boolean; status: 'ok' | 'error' | 'blocked'; output: string; files?: string[] }>;
  onToolStep?: (trace: ProviderToolStepTrace) => void;
}): Promise<{
  ok: boolean;
  reply: string;
  durationMs: number;
  modelUsed: string;
  roundsUsed: number;
  toolCallsCount: number;
  tokensUsed?: number;
  error?: string;
}> {
  const t0 = Date.now();
  const { target } = params;

  if (!target.provider.isLocal && params.privacyScope !== 'STANDARD_CLOUD_ALLOWED') {
    return {
      ok: false,
      reply: '',
      durationMs: Date.now() - t0,
      modelUsed: target.modelId,
      roundsUsed: 0,
      toolCallsCount: 0,
      error: `PrivacyGate (${params.privacyScope}) блокирует внешний провайдер ${target.provider.name}`,
    };
  }
  if (!target.hasKeyOrLocal) {
    return {
      ok: false,
      reply: '',
      durationMs: Date.now() - t0,
      modelUsed: target.modelId,
      roundsUsed: 0,
      toolCallsCount: 0,
      error: `Для ${target.provider.name} не задана переменная окружения ${target.provider.envKey}`,
    };
  }

  const readOnly =
    params.executionMode === 'ask' ||
    params.executionMode === 'plan' ||
    params.permissionPolicy === 'read_only';
  const maxRounds =
    params.maxRounds ?? (params.reasoningEffort === 'high' ? 6 : params.reasoningEffort === 'low' ? 2 : 4);

  const hasExternalMcps = (params.externalMcpSummaries?.length ?? 0) > 0;
  const availableTools = CUSTOM_AGENT_OPENAI_TOOLS.filter((t) => {
    const name = t.function.name;
    if (!hasExternalMcps && name === 'call_external_mcp') return false;
    if (readOnly) {
      if (name === 'propose_edit' || name === 'create_file_proposal' || name === 'run_command') return false;
      if (params.executionMode !== 'plan' && name === 'set_plan') return false;
    }
    return true;
  });

  const pinnedSkillsBlock =
    params.pinnedSkillGuides && params.pinnedSkillGuides.length > 0
      ? `Закреплённые навыки сессии (обязательно учитывай при решении):\n${params.pinnedSkillGuides
          .map((s) => `### ${s.id} (${s.title})\n${s.content.slice(0, 1000)}`)
          .join('\n\n')}`
      : '';
  const externalMcpBlock =
    params.externalMcpSummaries && params.externalMcpSummaries.length > 0
      ? `Подключённые внешние MCP-серверы (доступны через call_external_mcp):\n${params.externalMcpSummaries
          .map((m) => `• ${m.id} (${m.url}) — инструменты: ${m.tools.slice(0, 15).join(', ')}`)
          .join('\n')}`
      : '';

  const systemParts = [
    `Ты автономный инженерный агент OmniAgents OS (профиль: ${params.coder}, режим: ${params.executionMode}, политика: ${params.permissionPolicy}).`,
    'Используй реальные инструменты для чтения файлов, поиска, проверки git, typecheck, тестов и навыков перед ответом. Не выдумывай содержимое файлов.',
    params.executionMode === 'plan' ? 'В режиме PLAN не изменяй файлы: собери факты и вызови set_plan.' : '',
    params.executionMode === 'ask' ? 'В режиме ASK только читай проект и дай точный ответ со ссылками file:line.' : '',
    'Отвечай чётко на русском языке.',
    params.customRules?.trim() ? `Системные правила сессии:\n${params.customRules.trim()}` : '',
    pinnedSkillsBlock,
    externalMcpBlock,
    params.attachedSnippets.length > 0
      ? `Прикреплённые файлы проекта (@context):\n${params.attachedSnippets.join('\n\n')}`
      : '',
  ].filter(Boolean);

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (target.apiKey) headers['Authorization'] = `Bearer ${target.apiKey}`;

  const messages: Array<Record<string, unknown>> = [
    { role: 'system', content: systemParts.join('\n\n') },
    ...params.recentHistory.slice(-6).map((h) => ({
      role: h.role === 'user' ? 'user' : 'assistant',
      content: h.content,
    })),
    { role: 'user', content: params.userPrompt },
  ];

  const isAnthropic = target.provider.format === 'anthropic_messages';
  if (isAnthropic) {
    const anthropicTools = availableTools.map((t) => ({
      name: t.function.name,
      description: t.function.description,
      input_schema: t.function.parameters,
    }));
    const anthropicHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'anthropic-version': '2023-06-01',
    };
    if (target.apiKey) anthropicHeaders['x-api-key'] = target.apiKey;

    const anthropicMessages: Array<Record<string, unknown>> = [
      ...params.recentHistory.slice(-6).map((h) => ({
        role: h.role === 'user' ? 'user' : 'assistant',
        content: h.content,
      })),
      { role: 'user', content: params.userPrompt },
    ];

    let aRounds = 0;
    let aToolCalls = 0;
    let aTokens = 0;
    let aModelUsed = target.modelId;

    for (let round = 0; round < maxRounds; round += 1) {
      if (params.isCancelled?.()) {
        return {
          ok: false,
          reply: '',
          durationMs: Date.now() - t0,
          modelUsed: aModelUsed,
          roundsUsed: aRounds,
          toolCallsCount: aToolCalls,
          error: 'Остановлено пользователем',
        };
      }
      aRounds += 1;
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 35000);
        const resp = await fetch(target.endpointUrl, {
          method: 'POST',
          headers: anthropicHeaders,
          body: JSON.stringify({
            model: target.modelId,
            max_tokens: 1800,
            system: systemParts.join('\n\n'),
            messages: anthropicMessages,
            tools: anthropicTools,
          }),
          signal: ctrl.signal,
        });
        clearTimeout(timer);

        if (!resp.ok) {
          const errBody = await resp.text().catch(() => '');
          if (round === 0 && (resp.status === 400 || resp.status === 422) && /tool/i.test(errBody)) {
            const single = await executeProviderAgentTurn({
              target,
              privacyScope: params.privacyScope,
              coder: params.coder,
              executionMode: params.executionMode,
              customRules: params.customRules,
              attachedSnippets: params.attachedSnippets,
              recentHistory: params.recentHistory,
              userPrompt: params.userPrompt,
            });
            return { ...single, roundsUsed: single.ok ? 1 : 0, toolCallsCount: 0 };
          }
          return {
            ok: false,
            reply: '',
            durationMs: Date.now() - t0,
            modelUsed: aModelUsed,
            roundsUsed: aRounds,
            toolCallsCount: aToolCalls,
            error: `${target.provider.name} HTTP ${resp.status}: ${errBody.slice(0, 220)}`,
          };
        }

        const json = (await resp.json()) as {
          model?: string;
          content?: Array<{
            type?: string;
            text?: string;
            id?: string;
            name?: string;
            input?: Record<string, unknown>;
          }>;
          usage?: { input_tokens?: number; output_tokens?: number };
        };
        if (json.model) aModelUsed = json.model;
        aTokens += (json.usage?.input_tokens ?? 0) + (json.usage?.output_tokens ?? 0);

        const blocks = Array.isArray(json.content) ? json.content : [];
        const toolUses = blocks.filter((b) => b.type === 'tool_use' && b.name);
        if (toolUses.length === 0) {
          const replyText = blocks
            .filter((b) => b.type === 'text' && typeof b.text === 'string')
            .map((b) => b.text || '')
            .join('\n')
            .trim();
          if (!replyText) {
            return {
              ok: false,
              reply: '',
              durationMs: Date.now() - t0,
              modelUsed: aModelUsed,
              roundsUsed: aRounds,
              toolCallsCount: aToolCalls,
              error: `${target.provider.name} вернул пустой ответ`,
            };
          }
          return {
            ok: true,
            reply: replyText,
            durationMs: Date.now() - t0,
            modelUsed: aModelUsed,
            roundsUsed: aRounds,
            toolCallsCount: aToolCalls,
            tokensUsed: aTokens > 0 ? aTokens : undefined,
          };
        }

        anthropicMessages.push({ role: 'assistant', content: blocks });
        const resultBlocks: Array<Record<string, unknown>> = [];
        for (const tu of toolUses.slice(0, 6)) {
          const fnName = String(tu.name || '').trim();
          const fnArgs = tu.input && typeof tu.input === 'object' ? tu.input : {};
          const stepT0 = Date.now();
          const res = await params.executeTool(fnName, fnArgs);
          const stepMs = Date.now() - stepT0;
          aToolCalls += 1;
          params.onToolStep?.({
            tool: fnName,
            argsSummary: JSON.stringify(fnArgs).slice(0, 140),
            status: res.status,
            durationMs: stepMs,
            output: res.output.slice(0, 900),
            files: res.files,
          });
          resultBlocks.push({
            type: 'tool_result',
            tool_use_id: tu.id || `toolu_${aToolCalls}`,
            content: res.output.slice(0, 3500),
            is_error: !res.ok,
          });
        }
        anthropicMessages.push({ role: 'user', content: resultBlocks });
      } catch (err) {
        return {
          ok: false,
          reply: '',
          durationMs: Date.now() - t0,
          modelUsed: aModelUsed,
          roundsUsed: aRounds,
          toolCallsCount: aToolCalls,
          error: (err as Error).name === 'AbortError' ? `Таймаут ответа от ${target.provider.name}` : (err as Error).message,
        };
      }
    }

    return {
      ok: true,
      reply: `Достигнут лимит раундов инструментов (${maxRounds}). Выполненных вызовов: ${aToolCalls}.`,
      durationMs: Date.now() - t0,
      modelUsed: aModelUsed,
      roundsUsed: aRounds,
      toolCallsCount: aToolCalls,
      tokensUsed: aTokens > 0 ? aTokens : undefined,
    };
  }

  const isOllama = target.provider.format === 'ollama_chat';
  let roundsUsed = 0;
  let toolCallsCount = 0;
  let totalTokens = 0;
  let modelUsed = target.modelId;

  for (let round = 0; round < maxRounds; round += 1) {
    if (params.isCancelled?.()) {
      return {
        ok: false,
        reply: '',
        durationMs: Date.now() - t0,
        modelUsed,
        roundsUsed,
        toolCallsCount,
        error: 'Остановлено пользователем',
      };
    }

    roundsUsed += 1;
    const body: Record<string, unknown> = {
      model: target.modelId,
      messages,
      temperature: 0.2,
      stream: false,
      tools: availableTools,
      ...(isOllama ? {} : { max_tokens: 1600, tool_choice: 'auto' }),
    };

    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 35000);
      const resp = await fetch(target.endpointUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      clearTimeout(timer);

      if (!resp.ok) {
        const errBody = await resp.text().catch(() => '');
        // Graceful fallback if the provider/model does not support `tools`
        if (round === 0 && (resp.status === 400 || resp.status === 422) && /tool|function/i.test(errBody)) {
          const single = await executeProviderAgentTurn({
            target,
            privacyScope: params.privacyScope,
            coder: params.coder,
            executionMode: params.executionMode,
            customRules: params.customRules,
            attachedSnippets: params.attachedSnippets,
            recentHistory: params.recentHistory,
            userPrompt: params.userPrompt,
          });
          return { ...single, roundsUsed: single.ok ? 1 : 0, toolCallsCount: 0 };
        }
        return {
          ok: false,
          reply: '',
          durationMs: Date.now() - t0,
          modelUsed,
          roundsUsed,
          toolCallsCount,
          error: `${target.provider.name} HTTP ${resp.status}: ${errBody.slice(0, 220)}`,
        };
      }

      const json = (await resp.json()) as {
        model?: string;
        message?: { role?: string; content?: string; tool_calls?: RawToolCall[] };
        choices?: Array<{ message?: { role?: string; content?: string; tool_calls?: RawToolCall[] } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
        prompt_eval_count?: number;
        eval_count?: number;
      };
      if (json.model) modelUsed = json.model;
      totalTokens +=
        (json.usage?.prompt_tokens ?? json.prompt_eval_count ?? 0) +
        (json.usage?.completion_tokens ?? json.eval_count ?? 0);

      const assistantMsg = json.choices?.[0]?.message ?? json.message ?? {};
      const calls = Array.isArray(assistantMsg.tool_calls) ? assistantMsg.tool_calls : [];

      if (calls.length === 0) {
        const parsed = extractOpenAiAssistantTurn(json);
        if (!parsed.content) {
          return {
            ok: false,
            reply: '',
            durationMs: Date.now() - t0,
            modelUsed,
            roundsUsed,
            toolCallsCount,
            error: `${target.provider.name} вернул пустой ответ`,
          };
        }
        return {
          ok: true,
          reply: parsed.content,
          durationMs: Date.now() - t0,
          modelUsed,
          roundsUsed,
          toolCallsCount,
          tokensUsed: totalTokens > 0 ? totalTokens : undefined,
        };
      }

      messages.push({
        role: 'assistant',
        content: assistantMsg.content ?? '',
        tool_calls: calls,
      });

      for (const tc of calls.slice(0, 6)) {
        const fnName = String(tc.function?.name || '').trim();
        const fnArgs = parseToolArgs(tc.function?.arguments);
        const stepT0 = Date.now();
        const res = await params.executeTool(fnName, fnArgs);
        const stepMs = Date.now() - stepT0;
        toolCallsCount += 1;
        params.onToolStep?.({
          tool: fnName || 'unknown',
          argsSummary: JSON.stringify(fnArgs).slice(0, 140),
          status: res.status,
          durationMs: stepMs,
          output: res.output.slice(0, 900),
          files: res.files,
        });
        messages.push({
          role: 'tool',
          ...(tc.id ? { tool_call_id: tc.id } : {}),
          name: fnName,
          content: res.output.slice(0, 3500),
        });
      }
    } catch (err) {
      return {
        ok: false,
        reply: '',
        durationMs: Date.now() - t0,
        modelUsed,
        roundsUsed,
        toolCallsCount,
        error: (err as Error).name === 'AbortError' ? `Таймаут ответа от ${target.provider.name}` : (err as Error).message,
      };
    }
  }

  return {
    ok: true,
    reply: `Достигнут лимит раундов инструментов (${maxRounds}). Выполненных вызовов: ${toolCallsCount}. Уточните задачу или повысите глубину рассуждений (effort).`,
    durationMs: Date.now() - t0,
    modelUsed,
    roundsUsed,
    toolCallsCount,
    tokensUsed: totalTokens > 0 ? totalTokens : undefined,
  };
}

export interface LocalCoderExecResult {
  ok: boolean;
  coder: RemoteCoderKind;
  bin: string;
  argsPreview: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  error?: string;
}

const LOCAL_CODER_CLI_SPECS: Record<
  RemoteCoderKind,
  { bin: string; buildArgs: (prompt: string) => string[]; requiresExternalNetwork: boolean }
> = {
  claude_code: {
    bin: 'claude',
    buildArgs: (prompt) => ['-p', prompt, '--output-format', 'text'],
    requiresExternalNetwork: true,
  },
  codex: {
    bin: 'codex',
    buildArgs: (prompt) => ['exec', prompt],
    requiresExternalNetwork: true,
  },
  opencode: {
    bin: 'opencode',
    buildArgs: (prompt) => ['run', prompt],
    requiresExternalNetwork: true,
  },
  antigravity: {
    bin: 'gemini',
    buildArgs: (prompt) => ['-p', prompt],
    requiresExternalNetwork: true,
  },
  cursor: {
    bin: 'cursor',
    buildArgs: (prompt) => ['agent', '-p', prompt],
    requiresExternalNetwork: true,
  },
  omnicoder: {
    bin: 'node',
    buildArgs: () => ['-e', 'console.log("OmniCoder local runtime ready")'],
    requiresExternalNetwork: false,
  },
};

/**
 * Safely invokes an installed local coder CLI binary (non-interactive, shell: false, DCG guarded)
 * and injects OmniRoute gateway URLs into the child environment when enabled.
 */
export async function execLocalCoderCliPrompt(opts: {
  coder: RemoteCoderKind;
  prompt: string;
  cwd: string;
  baseUrl?: string;
  useOmniRoute?: boolean;
  timeoutMs?: number;
}): Promise<LocalCoderExecResult> {
  const t0 = Date.now();
  const spec = LOCAL_CODER_CLI_SPECS[opts.coder] ?? LOCAL_CODER_CLI_SPECS.claude_code;
  const cleanPrompt = String(opts.prompt || '').trim();
  if (!cleanPrompt) {
    return {
      ok: false,
      coder: opts.coder,
      bin: spec.bin,
      argsPreview: '',
      exitCode: null,
      stdout: '',
      stderr: '',
      durationMs: 0,
      error: 'Промпт для локального CLI-кодера не может быть пустым.',
    };
  }

  const dcg = evaluateDestructiveCommand(`${spec.bin} ${cleanPrompt.slice(0, 120)}`);
  if (dcg.verdict !== 'ALLOW') {
    return {
      ok: false,
      coder: opts.coder,
      bin: spec.bin,
      argsPreview: spec.bin,
      exitCode: null,
      stdout: '',
      stderr: '',
      durationMs: Date.now() - t0,
      error: `DCG Guard (${dcg.verdict}): ${dcg.reason}`,
    };
  }

  const args = spec.buildArgs(cleanPrompt);
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (opts.useOmniRoute && opts.baseUrl) {
    const cleanBase = opts.baseUrl.replace(/\/+$/, '');
    env.ANTHROPIC_BASE_URL = `${cleanBase}/api/omniroute`;
    env.OPENAI_BASE_URL = `${cleanBase}/api/omniroute/v1`;
    env.OMNI_SUBROUTER = '1';
  }

  const timeoutMs = Math.min(45_000, Math.max(2_000, Number(opts.timeoutMs ?? 20_000)));

  return await new Promise<LocalCoderExecResult>((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(spec.bin, args, {
        cwd: opts.cwd,
        env,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      resolve({
        ok: false,
        coder: opts.coder,
        bin: spec.bin,
        argsPreview: `${spec.bin} ${args.slice(0, 2).join(' ')}`,
        exitCode: null,
        stdout: '',
        stderr: '',
        durationMs: Date.now() - t0,
        error: `Не удалось запустить CLI «${spec.bin}»: ${(err as Error).message}`,
      });
      return;
    }

    const finish = (res: LocalCoderExecResult) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(res);
    };

    timer = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
      finish({
        ok: false,
        coder: opts.coder,
        bin: spec.bin,
        argsPreview: `${spec.bin} ${args[0] || ''}`,
        exitCode: null,
        stdout: stdout.slice(0, 8000),
        stderr: stderr.slice(0, 4000),
        durationMs: Date.now() - t0,
        error: `Таймаут выполнения CLI «${spec.bin}» (${timeoutMs} мс)`,
      });
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < 16_000) stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < 8_000) stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      const missing = (err as NodeJS.ErrnoException).code === 'ENOENT';
      finish({
        ok: false,
        coder: opts.coder,
        bin: spec.bin,
        argsPreview: `${spec.bin} ${args[0] || ''}`,
        exitCode: null,
        stdout: stdout.slice(0, 8000),
        stderr: stderr.slice(0, 4000),
        durationMs: Date.now() - t0,
        error: missing
          ? `CLI «${spec.bin}» не найден в PATH контейнера. Установите его на хосте или подключите через Host Daemon (WS).`
          : err.message,
      });
    });
    child.on('close', (code) => {
      finish({
        ok: code === 0,
        coder: opts.coder,
        bin: spec.bin,
        argsPreview: `${spec.bin} ${args[0] || ''}`,
        exitCode: code,
        stdout: stdout.trim().slice(0, 12_000),
        stderr: stderr.trim().slice(0, 4000),
        durationMs: Date.now() - t0,
        ...(code !== 0 ? { error: stderr.trim().slice(0, 400) || `CLI завершился с кодом ${code}` } : {}),
      });
    });
  });
}

