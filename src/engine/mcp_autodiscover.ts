import fs from 'node:fs';
import path from 'node:path';
import { blake3Hex } from './core_engine';

export interface DiscoveredMcpServerCandidate {
  id: string;
  name: string;
  sourceFile: string;
  sourceCoder: string;
  transport: 'streamable-http' | 'stdio';
  endpointUrl?: string;
  command?: string;
  args?: string[];
  alreadyRegistered: boolean;
  blockedReason?: string;
  fingerprint: string;
}

export interface McpAutoDiscoveryReport {
  scannedFiles: string[];
  foundFiles: string[];
  candidates: DiscoveredMcpServerCandidate[];
  skippedUnsafeCount: number;
  blake3: string;
}

const KNOWN_MCP_CONFIG_LOCATIONS: Array<{ relPath: string; sourceCoder: string; format: 'json' | 'toml' }> = [
  { relPath: '.mcp.json', sourceCoder: 'Claude Code', format: 'json' },
  { relPath: '.cursor/mcp.json', sourceCoder: 'Cursor', format: 'json' },
  { relPath: '.vscode/mcp.json', sourceCoder: 'VS Code / Copilot', format: 'json' },
  { relPath: 'opencode.json', sourceCoder: 'OpenCode', format: 'json' },
  { relPath: '.gemini/settings.json', sourceCoder: 'Antigravity / Gemini CLI', format: 'json' },
  { relPath: '.codex/config.toml', sourceCoder: 'Codex CLI', format: 'toml' },
  { relPath: '.omni/omnicoder.mcp.json', sourceCoder: 'OmniCoder', format: 'json' },
];

const SAFE_STDIO_BINS = new Set([
  'node',
  'npx',
  'python',
  'python3',
  'uv',
  'uvx',
  'deno',
  'bun',
  'bunx',
  'cargo',
  'go',
  'docker',
  'omni-mcp',
]);

function normalizeCandidateId(rawName: string, sourceCoder: string): string {
  const slug = rawName
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const base = slug || sourceCoder.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return base.startsWith('ext-') ? base : `ext-${base}`;
}

function validateSafeStdioCommand(command: string, args: string[]): string | undefined {
  const bin = path.basename(command.trim()).toLowerCase();
  if (!bin) return 'Пустая команда stdio';
  if (/[;&|`$<>]/.test(command)) return 'Недопустимые символы оболочки в команде';
  if (args.some((a) => /[;&|`$<>]/.test(a))) return 'Недопустимые метасимволы оболочки в аргументах';
  if (!SAFE_STDIO_BINS.has(bin) && !bin.endsWith('.js') && !bin.endsWith('.mjs')) {
    return `Исполняемый файл «${bin}» не входит в белый список локального stdio MCP`;
  }
  return undefined;
}

function validateSafeHttpUrl(urlStr: string): string | undefined {
  try {
    const parsed = new URL(urlStr.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return `Неподдерживаемый протокол ${parsed.protocol}`;
    }
    const host = parsed.hostname.toLowerCase();
    if (host === '169.254.169.254' || host === 'metadata.google.internal') {
      return 'Заблокирован облачный metadata endpoint (SSRF Guard)';
    }
    return undefined;
  } catch {
    return 'Некорректный URL MCP-сервера';
  }
}

function extractEntriesFromJson(
  parsed: Record<string, unknown>,
  relPath: string,
  sourceCoder: string,
): Array<{ name: string; raw: Record<string, unknown> }> {
  const results: Array<{ name: string; raw: Record<string, unknown> }> = [];

  // Standard Claude / Cursor / VS Code / Gemini: { mcpServers: { name: { ... } } } or { servers: { ... } }
  const containers = [
    parsed.mcpServers,
    parsed.servers,
    parsed.mcp,
  ];

  for (const container of containers) {
    if (!container || typeof container !== 'object' || Array.isArray(container)) continue;
    for (const [name, value] of Object.entries(container as Record<string, unknown>)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        results.push({ name, raw: value as Record<string, unknown> });
      }
    }
  }

  // Fallback for single-server JSON with top-level url or command
  if (results.length === 0 && (typeof parsed.url === 'string' || typeof parsed.command === 'string')) {
    results.push({ name: path.basename(relPath, '.json'), raw: parsed });
  }

  void sourceCoder;
  return results;
}

function extractEntriesFromToml(content: string): Array<{ name: string; raw: Record<string, unknown> }> {
  const results: Array<{ name: string; raw: Record<string, unknown> }> = [];
  const lines = content.split(/\r?\n/);
  let currentName: string | null = null;
  let currentObj: Record<string, unknown> = {};

  const flush = () => {
    if (currentName && Object.keys(currentObj).length > 0) {
      results.push({ name: currentName, raw: currentObj });
    }
    currentName = null;
    currentObj = {};
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const sectionMatch = /^\[mcp_servers\.([A-Za-z0-9_.-]+)\]$/.exec(line);
    if (sectionMatch) {
      flush();
      currentName = sectionMatch[1];
      continue;
    }
    if (line.startsWith('[')) {
      flush();
      continue;
    }
    if (!currentName) continue;

    const kvMatch = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(line);
    if (!kvMatch) continue;
    const key = kvMatch[1];
    const valRaw = kvMatch[2].trim();

    if (valRaw.startsWith('[') && valRaw.endsWith(']')) {
      const arr = Array.from(valRaw.matchAll(/"([^"]*)"|'([^']*)'/g)).map((m) => m[1] ?? m[2] ?? '');
      currentObj[key] = arr;
    } else if (
      (valRaw.startsWith('"') && valRaw.endsWith('"')) ||
      (valRaw.startsWith("'") && valRaw.endsWith("'"))
    ) {
      currentObj[key] = valRaw.slice(1, -1);
    }
  }
  flush();
  return results;
}

export function scanWorkspaceMcpConfigs(
  workspaceRoot: string,
  existingServerIds: Set<string> = new Set(),
  existingEndpoints: Set<string> = new Set(),
): McpAutoDiscoveryReport {
  const scannedFiles: string[] = [];
  const foundFiles: string[] = [];
  const candidates: DiscoveredMcpServerCandidate[] = [];
  const seenFingerprints = new Set<string>();
  let skippedUnsafeCount = 0;

  for (const loc of KNOWN_MCP_CONFIG_LOCATIONS) {
    scannedFiles.push(loc.relPath);
    const absPath = path.resolve(workspaceRoot, loc.relPath);
    const rootPrefix = workspaceRoot.endsWith(path.sep) ? workspaceRoot : `${workspaceRoot}${path.sep}`;
    if (!absPath.startsWith(rootPrefix) || !fs.existsSync(absPath)) continue;

    let rawContent = '';
    try {
      rawContent = fs.readFileSync(absPath, 'utf8');
    } catch {
      continue;
    }
    foundFiles.push(loc.relPath);

    let entries: Array<{ name: string; raw: Record<string, unknown> }> = [];
    if (loc.format === 'json') {
      try {
        const parsed = JSON.parse(rawContent) as Record<string, unknown>;
        entries = extractEntriesFromJson(parsed, loc.relPath, loc.sourceCoder);
      } catch {
        continue;
      }
    } else {
      entries = extractEntriesFromToml(rawContent);
    }

    for (const entry of entries) {
      const raw = entry.raw;
      const urlCandidate =
        typeof raw.url === 'string'
          ? raw.url.trim()
          : typeof raw.endpointUrl === 'string'
            ? raw.endpointUrl.trim()
            : typeof raw.serverUrl === 'string'
              ? raw.serverUrl.trim()
              : '';

      // Handle OpenCode array format: command: ["node", "scripts/omni-mcp-stdio.mjs"]
      let cmd = '';
      let args: string[] = [];
      if (Array.isArray(raw.command)) {
        const strArr = raw.command.map((x) => String(x || '').trim()).filter(Boolean);
        cmd = strArr[0] || '';
        args = strArr.slice(1);
      } else if (typeof raw.command === 'string') {
        cmd = raw.command.trim();
        args = Array.isArray(raw.args) ? raw.args.map((x) => String(x || '').trim()).filter(Boolean) : [];
      }

      if (!urlCandidate && !cmd) continue;

      const transport: 'streamable-http' | 'stdio' = urlCandidate ? 'streamable-http' : 'stdio';
      const id = normalizeCandidateId(entry.name, loc.sourceCoder);
      const fingerprint =
        transport === 'streamable-http'
          ? `http:${urlCandidate}`
          : `stdio:${cmd}:${args.join(' ')}`;

      if (seenFingerprints.has(`${loc.relPath}|${fingerprint}`)) continue;
      seenFingerprints.add(`${loc.relPath}|${fingerprint}`);

      const blockedReason =
        transport === 'streamable-http'
          ? validateSafeHttpUrl(urlCandidate)
          : validateSafeStdioCommand(cmd, args);
      if (blockedReason) skippedUnsafeCount += 1;

      const alreadyRegistered =
        existingServerIds.has(id) ||
        existingServerIds.has(entry.name) ||
        (transport === 'streamable-http' && existingEndpoints.has(urlCandidate));

      candidates.push({
        id,
        name: entry.name,
        sourceFile: loc.relPath,
        sourceCoder: loc.sourceCoder,
        transport,
        endpointUrl: transport === 'streamable-http' ? urlCandidate : undefined,
        command: transport === 'stdio' ? cmd : undefined,
        args: transport === 'stdio' ? args : undefined,
        alreadyRegistered,
        blockedReason,
        fingerprint,
      });
    }
  }

  return {
    scannedFiles,
    foundFiles,
    candidates,
    skippedUnsafeCount,
    blake3: blake3Hex(`${foundFiles.join(',')}|${candidates.map((c) => c.fingerprint).join('|')}`),
  };
}
