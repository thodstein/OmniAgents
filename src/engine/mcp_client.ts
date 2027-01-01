import { assertSafePublicUrl } from './live_runtime';
import { isLocalLoopbackUrl } from './models_and_registry';
import type { PrivacyScope } from './core_engine';

export interface RemoteMcpToolInfo {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
}

export interface RemoteMcpProbeResult {
  ok: boolean;
  url: string;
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

    // Best-effort initialized notification
    await postJsonRpc({
      url: validUrl.toString(),
      headers,
      sessionId: sid,
      timeoutMs: 3000,
      body: { jsonrpc: '2.0', method: 'notifications/initialized' },
    }).catch(() => null);

    // tools/list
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

    // Optional resources/list and prompts/list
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
      toolName: params.toolName,
      latencyMs: Date.now() - t0,
      isError: true,
      contentText: '',
      error: (err as Error).name === 'AbortError' ? 'timeout (15s)' : (err as Error).message,
    };
  }
}
