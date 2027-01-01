import { spawn } from 'node:child_process';
import path from 'node:path';
import { assertSafePublicUrl } from './live_runtime';
import { isLocalLoopbackUrl } from './models_and_registry';
import { evaluateDestructiveCommand, type PrivacyScope } from './core_engine';

export interface RemoteMcpToolInfo {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
}

export interface RemoteMcpProbeResult {
  ok: boolean;
  url: string;
  transport?: 'streamable-http' | 'stdio';
  latencyMs: number;
  protocolVersion?: string;
  serverInfo?: { name?: string; version?: string };
  sessionId?: string;
  tools: RemoteMcpToolInfo[];
  resourcesCount: number;
  promptsCount: number;
  error?: string;
}

export interface RemoteMcpCallResult {
  ok: boolean;
  url: string;
  transport?: 'streamable-http' | 'stdio';
  toolName: string;
  latencyMs: number;
  isError: boolean;
  contentText: string;
  rawResult?: unknown;
  error?: string;
}

export function validateExternalMcpUrl(rawUrl: string, privacyScope: PrivacyScope): { url: URL; isLocal: boolean } {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Укажите URL внешнего MCP-сервера (например https://example.com/mcp или http://127.0.0.1:3000/api/mcp/rpc)');
  }
  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Поддерживаются только протоколы http:// и https://');
  }
  const isLocal = isLocalLoopbackUrl(trimmed);
  if (!isLocal) {
    if (privacyScope !== 'STANDARD_CLOUD_ALLOWED') {
      throw new Error(`PrivacyGate (${privacyScope}) блокирует подключение к внешнему MCP-серверу ${parsed.hostname}`);
    }
    assertSafePublicUrl(trimmed);
  }
  return { url: parsed, isLocal };
}

function parseMaybeSseJson(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed) as Record<string, unknown>;
  }
  // Streamable HTTP servers may reply with SSE ("event: message\ndata: {...}")
  const lines = trimmed.split(/\r?\n/);
  let lastJson: Record<string, unknown> | null = null;
  for (const line of lines) {
    if (line.startsWith('data:')) {
      const payload = line.slice(5).trim();
      if (payload && payload !== '[DONE]') {
        try {
          lastJson = JSON.parse(payload) as Record<string, unknown>;
        } catch {
          // ignore non-JSON SSE chunks
        }
      }
    }
  }
  return lastJson;
}

async function postJsonRpc(params: {
  url: string;
  body: Record<string, unknown>;
  headers: Record<string, string>;
  sessionId?: string;
  timeoutMs?: number;
}): Promise<{ status: number; sessionId?: string; json: Record<string, unknown> | null; rawText: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), params.timeoutMs ?? 8000);
  try {
    const reqHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...params.headers,
    };
    if (params.sessionId) {
      reqHeaders['Mcp-Session-Id'] = params.sessionId;
    }
    const resp = await fetch(params.url, {
      method: 'POST',
      headers: reqHeaders,
      body: JSON.stringify(params.body),
      signal: ctrl.signal,
    });
    const nextSid = resp.headers.get('mcp-session-id') || params.sessionId;
    const rawText = await resp.text().catch(() => '');
    let json: Record<string, unknown> | null = null;
    try {
      json = parseMaybeSseJson(rawText);
    } catch {
      json = null;
    }
    return { status: resp.status, sessionId: nextSid, json, rawText };
  } finally {
    clearTimeout(timer);
  }
}

export async function probeRemoteMcpServer(params: {
  url: string;
  privacyScope: PrivacyScope;
  authEnvKey?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
}): Promise<RemoteMcpProbeResult> {
  const t0 = Date.now();
  const env = params.env ?? process.env;
  let validUrl: URL;
  try {
    validUrl = validateExternalMcpUrl(params.url, params.privacyScope).url;
  } catch (err) {
    return {
      ok: false,
      url: params.url,
      transport: 'streamable-http',
      latencyMs: Date.now() - t0,
      tools: [],
      resourcesCount: 0,
      promptsCount: 0,
      error: (err as Error).message,
    };
  }

  const headers: Record<string, string> = {};
  const token = params.authEnvKey ? String(env[params.authEnvKey] || '').trim() : '';
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const init = await postJsonRpc({
      url: validUrl.toString(),
      headers,
      timeoutMs: params.timeoutMs,
      body: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          clientInfo: { name: 'omniagents-os-hub', version: '8.4.0' },
        },
      },
    });
    if (init.status < 200 || init.status >= 300 || !init.json || init.json.error) {
      const errObj = init.json?.error as { message?: string } | undefined;
      return {
        ok: false,
        url: validUrl.toString(),
        transport: 'streamable-http',
        latencyMs: Date.now() - t0,
        tools: [],
        resourcesCount: 0,
        promptsCount: 0,
        error: errObj?.message || `HTTP ${init.status}: ${init.rawText.slice(0, 160) || 'нет ответа initialize'}`,
      };
    }

    const initRes = (init.json.result ?? {}) as {
      protocolVersion?: string;
      serverInfo?: { name?: string; version?: string };
    };
    const sid = init.sessionId;

    await postJsonRpc({
      url: validUrl.toString(),
      headers,
      sessionId: sid,
      timeoutMs: 3000,
      body: { jsonrpc: '2.0', method: 'notifications/initialized' },
    }).catch(() => null);

    const toolsRpc = await postJsonRpc({
      url: validUrl.toString(),
      headers,
      sessionId: sid,
      timeoutMs: params.timeoutMs,
      body: { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
    });
    const rawTools = ((toolsRpc.json?.result as { tools?: unknown[] } | undefined)?.tools ?? []) as Array<{
      name?: string;
      description?: string;
      inputSchema?: Record<string, unknown>;
    }>;
    const tools: RemoteMcpToolInfo[] = rawTools
      .filter((t) => typeof t.name === 'string' && t.name.trim())
      .map((t) => ({
        name: String(t.name).trim(),
        description: String(t.description || '').slice(0, 260),
        inputSchema: t.inputSchema,
      }));

    let resourcesCount = 0;
    let promptsCount = 0;
    const resRpc = await postJsonRpc({
      url: validUrl.toString(),
      headers,
      sessionId: sid,
      timeoutMs: 3000,
      body: { jsonrpc: '2.0', id: 3, method: 'resources/list', params: {} },
    }).catch(() => null);
    if (resRpc?.json?.result && Array.isArray((resRpc.json.result as { resources?: unknown[] }).resources)) {
      resourcesCount = (resRpc.json.result as { resources: unknown[] }).resources.length;
    }

    const prRpc = await postJsonRpc({
      url: validUrl.toString(),
      headers,
      sessionId: sid,
      timeoutMs: 3000,
      body: { jsonrpc: '2.0', id: 4, method: 'prompts/list', params: {} },
    }).catch(() => null);
    if (prRpc?.json?.result && Array.isArray((prRpc.json.result as { prompts?: unknown[] }).prompts)) {
      promptsCount = (prRpc.json.result as { prompts: unknown[] }).prompts.length;
    }

    return {
      ok: true,
      url: validUrl.toString(),
      transport: 'streamable-http',
      latencyMs: Date.now() - t0,
      protocolVersion: initRes.protocolVersion || '2024-11-05',
      serverInfo: initRes.serverInfo,
      sessionId: sid,
      tools,
      resourcesCount,
      promptsCount,
    };
  } catch (err) {
    return {
      ok: false,
      url: validUrl.toString(),
      transport: 'streamable-http',
      latencyMs: Date.now() - t0,
      tools: [],
      resourcesCount: 0,
      promptsCount: 0,
      error: (err as Error).name === 'AbortError' ? 'timeout (8s)' : (err as Error).message,
    };
  }
}

export async function callRemoteMcpTool(params: {
  url: string;
  toolName: string;
  args: Record<string, unknown>;
  privacyScope: PrivacyScope;
  authEnvKey?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
}): Promise<RemoteMcpCallResult> {
  const t0 = Date.now();
  const env = params.env ?? process.env;
  let validUrl: URL;
  try {
    validUrl = validateExternalMcpUrl(params.url, params.privacyScope).url;
  } catch (err) {
    return {
      ok: false,
      url: params.url,
      transport: 'streamable-http',
      toolName: params.toolName,
      latencyMs: Date.now() - t0,
      isError: true,
      contentText: '',
      error: (err as Error).message,
    };
  }

  const headers: Record<string, string> = {};
  const token = params.authEnvKey ? String(env[params.authEnvKey] || '').trim() : '';
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const init = await postJsonRpc({
      url: validUrl.toString(),
      headers,
      timeoutMs: params.timeoutMs,
      body: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          clientInfo: { name: 'omniagents-os-hub', version: '8.4.0' },
        },
      },
    });
    const sid = init.sessionId;
    await postJsonRpc({
      url: validUrl.toString(),
      headers,
      sessionId: sid,
      timeoutMs: 3000,
      body: { jsonrpc: '2.0', method: 'notifications/initialized' },
    }).catch(() => null);

    const callRpc = await postJsonRpc({
      url: validUrl.toString(),
      headers,
      sessionId: sid,
      timeoutMs: params.timeoutMs ?? 15000,
      body: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: params.toolName,
          arguments: params.args ?? {},
        },
      },
    });

    if (callRpc.status < 200 || callRpc.status >= 300 || callRpc.json?.error) {
      const errObj = callRpc.json?.error as { message?: string } | undefined;
      return {
        ok: false,
        url: validUrl.toString(),
        transport: 'streamable-http',
        toolName: params.toolName,
        latencyMs: Date.now() - t0,
        isError: true,
        contentText: '',
        error: errObj?.message || `HTTP ${callRpc.status}: ${callRpc.rawText.slice(0, 200)}`,
      };
    }

    const result = (callRpc.json?.result ?? {}) as {
      content?: Array<{ type?: string; text?: string }>;
      isError?: boolean;
      structuredContent?: unknown;
    };
    const contentText = Array.isArray(result.content)
      ? result.content.map((c) => (typeof c.text === 'string' ? c.text : JSON.stringify(c))).join('\n')
      : JSON.stringify(result.structuredContent ?? result, null, 2);

    return {
      ok: !result.isError,
      url: validUrl.toString(),
      transport: 'streamable-http',
      toolName: params.toolName,
      latencyMs: Date.now() - t0,
      isError: Boolean(result.isError),
      contentText,
      rawResult: result.structuredContent ?? result,
    };
  } catch (err) {
    return {
      ok: false,
      url: validUrl.toString(),
      transport: 'streamable-http',
      toolName: params.toolName,
      latencyMs: Date.now() - t0,
      isError: true,
      contentText: '',
      error: (err as Error).name === 'AbortError' ? 'timeout (15s)' : (err as Error).message,
    };
  }
}

// ============================================================================
// LOCAL STDIO MCP TRANSPORT (Child Process JSON-RPC 2.0 guarded by DCG)
// ============================================================================

const ALLOWED_STDIO_EXECUTABLES = new Set([
  'node',
  'npx',
  'tsx',
  'python',
  'python3',
  'uvx',
  'uv',
  'deno',
  'bun',
  'cargo',
  'omni-ast-mcp',
  'omni-mcp-stdio',
]);

export function validateStdioMcpCommand(command: string, args: string[] = []): {
  command: string;
  args: string[];
  displayLabel: string;
} {
  const cleanCmd = String(command || '').trim();
  if (!cleanCmd) {
    throw new Error('Укажите команду запуска stdio MCP-сервера (например node, npx, uvx, python3)');
  }
  if (/[;&|`$<>()\r\n]/.test(cleanCmd)) {
    throw new Error('Команда stdio MCP содержит запрещённые shell-символы');
  }
  const baseBin = path.basename(cleanCmd).toLowerCase().replace(/\.(exe|cmd|mjs)$/i, '');
  if (!ALLOWED_STDIO_EXECUTABLES.has(baseBin) && !cleanCmd.startsWith('scripts/') && !cleanCmd.startsWith('.omni/')) {
    throw new Error(
      `DCG Stdio Allowlist: бинарник «${baseBin}» не разрешён для stdio MCP (допустимы: ${Array.from(ALLOWED_STDIO_EXECUTABLES).join(', ')})`,
    );
  }
  const cleanArgs = (Array.isArray(args) ? args : []).map((a) => String(a)).filter((a) => a.length > 0);
  for (const a of cleanArgs) {
    if (/[;&|`$<>()\r\n]/.test(a)) {
      throw new Error(`Аргумент stdio MCP содержит запрещённые метасимволы: ${a}`);
    }
  }
  const fullLine = [cleanCmd, ...cleanArgs].join(' ');
  const dcg = evaluateDestructiveCommand(fullLine);
  if (dcg.verdict !== 'ALLOW') {
    throw new Error(`DCG Guard заблокировал stdio MCP команду (${dcg.verdict}): ${dcg.reason}`);
  }
  return { command: cleanCmd, args: cleanArgs, displayLabel: `stdio://${fullLine}` };
}

async function runStdioJsonRpcSession(params: {
  command: string;
  args: string[];
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  requests: Array<{ id?: number; method: string; params?: Record<string, unknown> }>;
  timeoutMs?: number;
}): Promise<Map<number, Record<string, unknown>>> {
  const validated = validateStdioMcpCommand(params.command, params.args);
  const timeoutMs = params.timeoutMs ?? 8000;
  const cwd = params.cwd ? path.resolve(params.cwd) : process.cwd();

  return await new Promise<Map<number, Record<string, unknown>>>((resolve, reject) => {
    const child = spawn(validated.command, validated.args, {
      cwd,
      env: params.env ?? process.env,
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const responses = new Map<number, Record<string, unknown>>();
    const expectedIds = params.requests.filter((r) => typeof r.id === 'number').map((r) => Number(r.id));
    let stdoutBuf = '';
    let stderrBuf = '';
    let settled = false;

    const cleanup = () => {
      try {
        if (!child.killed) child.kill('SIGTERM');
      } catch {
        // ignore
      }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(`stdio MCP таймаут (${timeoutMs}мс). stderr: ${stderrBuf.slice(0, 200)}`));
    }, timeoutMs);

    const tryFinish = () => {
      if (settled) return;
      if (expectedIds.every((id) => responses.has(id))) {
        settled = true;
        clearTimeout(timer);
        cleanup();
        resolve(responses);
      }
    };

    child.stdout.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString('utf8');
      let nlIdx: number;
      while ((nlIdx = stdoutBuf.indexOf('\n')) >= 0) {
        const line = stdoutBuf.slice(0, nlIdx).trim();
        stdoutBuf = stdoutBuf.slice(nlIdx + 1);
        if (!line || !line.startsWith('{')) continue;
        try {
          const parsed = JSON.parse(line) as Record<string, unknown>;
          if (typeof parsed.id === 'number') {
            responses.set(parsed.id, parsed);
          }
        } catch {
          // ignore partial or log lines
        }
      }
      tryFinish();
    });

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderrBuf.length < 2000) stderrBuf += chunk.toString('utf8');
    });

    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error(`Ошибка запуска stdio MCP "${validated.command}": ${err.message}`));
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (expectedIds.every((id) => responses.has(id))) {
        resolve(responses);
      } else {
        reject(new Error(`stdio MCP завершился с кодом ${code} до ответа. stderr: ${stderrBuf.slice(0, 240)}`));
      }
    });

    for (const req of params.requests) {
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...req }) + '\n');
    }
    child.stdin.end();
  });
}

export async function probeStdioMcpServer(params: {
  command: string;
  args?: string[];
  cwd?: string;
  authEnvKey?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
}): Promise<RemoteMcpProbeResult> {
  const t0 = Date.now();
  const displayUrl = `stdio://${params.command} ${(params.args ?? []).join(' ')}`.trim();
  try {
    const responses = await runStdioJsonRpcSession({
      command: params.command,
      args: params.args ?? [],
      cwd: params.cwd,
      env: params.env,
      timeoutMs: params.timeoutMs,
      requests: [
        {
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {} },
            clientInfo: { name: 'omniagents-os-stdio', version: '8.4.0' },
          },
        },
        { method: 'notifications/initialized' },
        { id: 2, method: 'tools/list', params: {} },
        { id: 3, method: 'resources/list', params: {} },
        { id: 4, method: 'prompts/list', params: {} },
      ],
    });
    const initJson = responses.get(1);
    const toolsJson = responses.get(2);
    const resJson = responses.get(3);
    const prJson = responses.get(4);
    const initRes = (initJson?.result ?? {}) as {
      protocolVersion?: string;
      serverInfo?: { name?: string; version?: string };
    };
    const rawTools = ((toolsJson?.result as { tools?: unknown[] } | undefined)?.tools ?? []) as Array<{
      name?: string;
      description?: string;
      inputSchema?: Record<string, unknown>;
    }>;
    const tools: RemoteMcpToolInfo[] = rawTools
      .filter((t) => typeof t.name === 'string' && t.name.trim())
      .map((t) => ({
        name: String(t.name).trim(),
        description: String(t.description || '').slice(0, 260),
        inputSchema: t.inputSchema,
      }));
    const resourcesCount = Array.isArray((resJson?.result as { resources?: unknown[] } | undefined)?.resources)
      ? (resJson!.result as { resources: unknown[] }).resources.length
      : 0;
    const promptsCount = Array.isArray((prJson?.result as { prompts?: unknown[] } | undefined)?.prompts)
      ? (prJson!.result as { prompts: unknown[] }).prompts.length
      : 0;

    return {
      ok: true,
      url: displayUrl,
      transport: 'stdio',
      latencyMs: Date.now() - t0,
      protocolVersion: initRes.protocolVersion || '2024-11-05',
      serverInfo: initRes.serverInfo,
      tools,
      resourcesCount,
      promptsCount,
    };
  } catch (err) {
    return {
      ok: false,
      url: displayUrl,
      transport: 'stdio',
      latencyMs: Date.now() - t0,
      tools: [],
      resourcesCount: 0,
      promptsCount: 0,
      error: (err as Error).message,
    };
  }
}

export async function callStdioMcpTool(params: {
  command: string;
  args?: string[];
  cwd?: string;
  toolName: string;
  toolArgs: Record<string, unknown>;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
}): Promise<RemoteMcpCallResult> {
  const t0 = Date.now();
  const displayUrl = `stdio://${params.command} ${(params.args ?? []).join(' ')}`.trim();
  try {
    const responses = await runStdioJsonRpcSession({
      command: params.command,
      args: params.args ?? [],
      cwd: params.cwd,
      env: params.env,
      timeoutMs: params.timeoutMs ?? 15000,
      requests: [
        {
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2024-11-05',
            capabilities: { tools: {} },
            clientInfo: { name: 'omniagents-os-stdio', version: '8.4.0' },
          },
        },
        { method: 'notifications/initialized' },
        {
          id: 2,
          method: 'tools/call',
          params: { name: params.toolName, arguments: params.toolArgs ?? {} },
        },
      ],
    });
    const callJson = responses.get(2);
    if (!callJson || callJson.error) {
      const errObj = callJson?.error as { message?: string } | undefined;
      return {
        ok: false,
        url: displayUrl,
        transport: 'stdio',
        toolName: params.toolName,
        latencyMs: Date.now() - t0,
        isError: true,
        contentText: '',
        error: errObj?.message || 'stdio tools/call не вернул результат',
      };
    }
    const result = (callJson.result ?? {}) as {
      content?: Array<{ type?: string; text?: string }>;
      isError?: boolean;
      structuredContent?: unknown;
    };
    const contentText = Array.isArray(result.content)
      ? result.content.map((c) => (typeof c.text === 'string' ? c.text : JSON.stringify(c))).join('\n')
      : JSON.stringify(result.structuredContent ?? result, null, 2);

    return {
      ok: !result.isError,
      url: displayUrl,
      transport: 'stdio',
      toolName: params.toolName,
      latencyMs: Date.now() - t0,
      isError: Boolean(result.isError),
      contentText,
      rawResult: result.structuredContent ?? result,
    };
  } catch (err) {
    return {
      ok: false,
      url: displayUrl,
      transport: 'stdio',
      toolName: params.toolName,
      latencyMs: Date.now() - t0,
      isError: true,
      contentText: '',
      error: (err as Error).message,
    };
  }
}

