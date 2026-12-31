#!/usr/bin/env node
/**
 * Real MCP JSON-RPC 2.0 stdio server for OmniAgents OS.
 * Referenced by directed `.mcp.json`, `.codex/config.toml`, `.gemini/settings.json`,
 * `opencode.json`, `.cursor/mcp.json`, and `mcp_config.json` so real coding agents
 * (Claude Code, Codex, Antigravity, Gemini CLI, OpenCode, Cursor) can spawn and use real tools.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_ROOT = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const skillsArg = args.find((a) => a.startsWith('--skills='))?.slice('--skills='.length) ?? 'all';
const toolsArg = args.find((a) => a.startsWith('--tools='))?.slice('--tools='.length) ?? 'all';
const pluginsArg = args.find((a) => a.startsWith('--plugins='))?.slice('--plugins='.length) ?? 'all';
const targetLabel = args.find((a) => a.startsWith('--target='))?.slice('--target='.length) ?? 'workspace';

const ACTIVE_SKILLS = skillsArg === 'all' ? null : new Set(skillsArg.split(',').filter(Boolean));
const ACTIVE_TOOLS = toolsArg === 'all' ? null : new Set(toolsArg.split(',').filter(Boolean));
const ACTIVE_PLUGINS = pluginsArg === 'all' ? null : new Set(pluginsArg.split(',').filter(Boolean));

const SKIP_WALK = new Set(['node_modules', 'target', '.git', 'dist', '.playwright-cli', 'distill']);

function walkTextFiles(dirAbs, maxFiles = 300) {
  const out = [];
  const visit = (d) => {
    if (out.length >= maxFiles) return;
    let ents;
    try {
      ents = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of ents) {
      if (out.length >= maxFiles) break;
      if (SKIP_WALK.has(ent.name)) continue;
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) visit(full);
      else if (ent.isFile()) out.push(full);
    }
  };
  visit(dirAbs);
  return out;
}

function loadLocalSkills() {
  const skillsDir = path.join(WORKSPACE_ROOT, 'skills');
  if (!fs.existsSync(skillsDir)) return [];
  const entries = fs.readdirSync(skillsDir).sort();
  const out = [];
  for (const dir of entries) {
    const mdPath = path.join(skillsDir, dir, 'SKILL.md');
    const compactPath = path.join(skillsDir, dir, 'compact.md');
    if (!fs.existsSync(mdPath)) continue;
    const raw = fs.readFileSync(mdPath, 'utf-8');
    const idMatch = raw.match(/^id:\s*(.+)$/m) || raw.match(/^name:\s*(.+)$/m);
    const titleMatch = raw.match(/^title:\s*"?(.+?)"?$/m) || raw.match(/^description:\s*"?(.+?)"?$/m);
    const id = idMatch ? idMatch[1].trim() : dir.replace(/^\d+-/, '');
    if (ACTIVE_SKILLS && !ACTIVE_SKILLS.has(id)) continue;
    out.push({
      id,
      dir,
      title: titleMatch ? titleMatch[1].trim() : id,
      compact: fs.existsSync(compactPath) ? fs.readFileSync(compactPath, 'utf-8').trim() : '',
    });
  }
  return out;
}

function runFrankenstein(subcommand, inputText = '') {
  const binPath = path.join(WORKSPACE_ROOT, '.omni', 'donors', 'bin', 'omni-frankenstein');
  if (fs.existsSync(binPath)) {
    const stdout = execFileSync(binPath, [subcommand], {
      input: inputText,
      encoding: 'utf-8',
      timeout: 5000,
    });
    try {
      return { runtime: 'rust-binary', result: JSON.parse(stdout) };
    } catch {
      return { runtime: 'rust-binary', result: stdout.trim() };
    }
  }
  return {
    runtime: 'node-native',
    subcommand,
    inputLength: inputText.length,
  };
}

const ALL_TOOL_DEFS = [
  {
    name: 'omni_discover_tools',
    description: 'Search directed OmniAgents skills, plugins, and MCP servers in this workspace.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: [] },
  },
  {
    name: 'omni_skill_read',
    description: 'Read compact.md or full SKILL.md for a directed engineering skill.',
    inputSchema: {
      type: 'object',
      properties: { skill_id: { type: 'string' }, mode: { type: 'string', enum: ['compact', 'full'] } },
      required: ['skill_id'],
    },
  },
  {
    name: 'omni_frankenstein_run',
    description: 'Run one of the 23 Pure-Rust Frankenstein engines (rtk-cluster, dcg-guard, ruskel-digest, gemini-sanitize, codex-mcp-toml, cc-switch-redact).',
    inputSchema: {
      type: 'object',
      properties: { subcommand: { type: 'string' }, input: { type: 'string' } },
      required: ['subcommand'],
    },
  },
  {
    name: 'omni_dcg_guard',
    description: 'Evaluate a shell command against Destructive Command Guard (dcg-guard) before execution.',
    inputSchema: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] },
  },
  {
    name: 'omni_secret_redact',
    description: 'Redact API keys and OAuth tokens before logging or persisting traces.',
    inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
  },
  {
    name: 'omni_ast_grep',
    description: 'Structural AST code search via installed ast-grep donor binary.',
    inputSchema: { type: 'object', properties: { pattern: { type: 'string' } }, required: ['pattern'] },
  },
  {
    name: 'omni_d2_render',
    description: 'Render architecture diagram DSL to vector SVG via installed d2 donor binary.',
    inputSchema: { type: 'object', properties: { source: { type: 'string' } }, required: ['source'] },
  },
  {
    name: 'omni_rg_search',
    description: 'Fast regex/text search across workspace source files (native rg replacement).',
    inputSchema: { type: 'object', properties: { query: { type: 'string' }, subDir: { type: 'string' } }, required: ['query'] },
  },
  {
    name: 'omni_fd_find',
    description: 'Fast file & extension discovery in workspace (native fd replacement).',
    inputSchema: { type: 'object', properties: { pattern: { type: 'string' }, ext: { type: 'string' } }, required: [] },
  },
  {
    name: 'omni_gitleaks_scan',
    description: 'Scan workspace source files for leaked API tokens and private keys.',
    inputSchema: { type: 'object', properties: { subDir: { type: 'string' } }, required: [] },
  },
  {
    name: 'omni_git_status',
    description: 'Inspect git branch status and latest commits safely.',
    inputSchema: { type: 'object', properties: {}, required: [] },
  },
];

function getExposedTools() {
  if (!ACTIVE_TOOLS) return ALL_TOOL_DEFS;
  const matched = ALL_TOOL_DEFS.filter((t) => ACTIVE_TOOLS.has(t.name));
  return matched.length > 0 ? matched : ALL_TOOL_DEFS;
}

function handleToolCall(name, toolArgs = {}) {
  if (name === 'omni_discover_tools') {
    const q = String(toolArgs.query ?? '').toLowerCase();
    const skills = loadLocalSkills().filter((s) => !q || s.id.toLowerCase().includes(q) || s.title.toLowerCase().includes(q));
    return {
      target: targetLabel,
      totalSkillsActive: skills.length,
      pluginsActive: ACTIVE_PLUGINS ? Array.from(ACTIVE_PLUGINS) : ['omni-frankenstein', 'd2', 'ast-grep', 'typst', 'agentsync'],
      skills: skills.slice(0, 15).map((s) => ({ id: s.id, title: s.title })),
      tools: getExposedTools().map((t) => t.name),
    };
  }
  if (name === 'omni_skill_read') {
    const id = String(toolArgs.skill_id ?? '');
    const skills = loadLocalSkills();
    const found = skills.find((s) => s.id === id);
    if (!found) return { error: `Skill "${id}" not found in directed set` };
    const fullPath = path.join(WORKSPACE_ROOT, 'skills', found.dir, 'SKILL.md');
    return {
      id: found.id,
      title: found.title,
      content: toolArgs.mode === 'full' && fs.existsSync(fullPath) ? fs.readFileSync(fullPath, 'utf-8') : found.compact,
    };
  }
  if (name === 'omni_frankenstein_run') {
    return runFrankenstein(String(toolArgs.subcommand ?? 'self-test'), String(toolArgs.input ?? ''));
  }
  if (name === 'omni_dcg_guard') {
    return runFrankenstein('dcg-guard', String(toolArgs.command ?? ''));
  }
  if (name === 'omni_secret_redact') {
    return runFrankenstein('cc-switch-redact', String(toolArgs.text ?? ''));
  }
  if (name === 'omni_ast_grep') {
    const binPath = path.join(WORKSPACE_ROOT, '.omni', 'donors', 'bin', 'ast-grep');
    if (!fs.existsSync(binPath)) return { error: 'ast-grep binary not installed in .omni/donors/bin/ast-grep' };
    const out = execFileSync(binPath, ['run', '-p', String(toolArgs.pattern ?? 'pub fn $NAME($$$)'), '--json=compact', 'crates'], {
      cwd: WORKSPACE_ROOT,
      encoding: 'utf-8',
      timeout: 5000,
    });
    const parsed = JSON.parse(out || '[]');
    return { matchCount: Array.isArray(parsed) ? parsed.length : 0, matches: Array.isArray(parsed) ? parsed.slice(0, 15) : [] };
  }
  if (name === 'omni_d2_render') {
    const binPath = path.join(WORKSPACE_ROOT, '.omni', 'donors', 'bin', 'd2');
    if (!fs.existsSync(binPath)) return { error: 'd2 binary not installed in .omni/donors/bin/d2' };
    const svg = execFileSync(binPath, ['-', '-'], {
      input: String(toolArgs.source ?? 'a -> b'),
      encoding: 'utf-8',
      timeout: 5000,
    });
    return { svgBytes: Buffer.byteLength(svg), svg: svg.slice(0, 8000) };
  }
  if (name === 'omni_rg_search') {
    const q = String(toolArgs.query ?? '').toLowerCase();
    const sub = String(toolArgs.subDir ?? '.').replace(/\.\./g, '');
    const root = path.resolve(WORKSPACE_ROOT, sub);
    const files = walkTextFiles(root.startsWith(WORKSPACE_ROOT) ? root : WORKSPACE_ROOT, 300);
    const matches = [];
    for (const f of files) {
      if (/\.(png|jpg|zip|gz|glb|pdf|wasm)$/i.test(f)) continue;
      try {
        const lines = fs.readFileSync(f, 'utf-8').split('\n');
        for (let i = 0; i < lines.length; i++) {
          if (q && lines[i].toLowerCase().includes(q)) {
            matches.push({ file: path.relative(WORKSPACE_ROOT, f), line: i + 1, text: lines[i].trim().slice(0, 160) });
            if (matches.length >= 25) break;
          }
        }
      } catch {
        // skip
      }
      if (matches.length >= 25) break;
    }
    return { filesScanned: files.length, matchCount: matches.length, matches };
  }
  if (name === 'omni_fd_find') {
    const pat = String(toolArgs.pattern ?? '').toLowerCase();
    const ext = String(toolArgs.ext ?? '').toLowerCase().replace(/^\./, '');
    const files = walkTextFiles(WORKSPACE_ROOT, 500)
      .map((f) => path.relative(WORKSPACE_ROOT, f))
      .filter((rel) => (!ext || rel.toLowerCase().endsWith(`.${ext}`)) && (!pat || rel.toLowerCase().includes(pat)))
      .slice(0, 40);
    return { count: files.length, files };
  }
  if (name === 'omni_gitleaks_scan') {
    const files = walkTextFiles(WORKSPACE_ROOT, 250);
    const re = /\b(?:sk-ant-[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{16,}|ghp_[A-Za-z0-9]{16,}|AKIA[0-9A-Z]{16})\b/;
    const findings = [];
    for (const f of files) {
      if (/\.(png|jpg|zip|gz|glb|pdf|wasm)$/i.test(f)) continue;
      try {
        const lines = fs.readFileSync(f, 'utf-8').split('\n');
        lines.forEach((ln, idx) => {
          const m = re.exec(ln);
          if (m) findings.push({ file: path.relative(WORKSPACE_ROOT, f), line: idx + 1, preview: `${m[0].slice(0, 5)}***` });
        });
      } catch {
        // skip
      }
    }
    return { filesScanned: files.length, findingsCount: findings.length, findings: findings.slice(0, 20) };
  }
  if (name === 'omni_git_status') {
    const status = execFileSync('git', ['status', '-sb'], { cwd: WORKSPACE_ROOT, encoding: 'utf-8', timeout: 4000 }).trim();
    const log = execFileSync('git', ['log', '-n', '5', '--oneline'], { cwd: WORKSPACE_ROOT, encoding: 'utf-8', timeout: 4000 }).trim();
    return { status, recentCommits: log.split('\n') };
  }
  return { error: `Unknown tool: ${name}` };
}

function sendResponse(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }
  const id = req.id;
  const method = req.method;

  if (method === 'notifications/initialized' || id === undefined) {
    return;
  }

  if (method === 'initialize') {
    sendResponse({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: { listChanged: true } },
        serverInfo: { name: `omniagents-mcp-${targetLabel}`, version: '8.1.1' },
      },
    });
    return;
  }

  if (method === 'tools/list') {
    sendResponse({
      jsonrpc: '2.0',
      id,
      result: { tools: getExposedTools() },
    });
    return;
  }

  if (method === 'tools/call') {
    try {
      const data = handleToolCall(req.params?.name, req.params?.arguments ?? {});
      sendResponse({
        jsonrpc: '2.0',
        id,
        result: {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
          structuredContent: data,
          isError: Boolean(data?.error),
        },
      });
    } catch (err) {
      sendResponse({
        jsonrpc: '2.0',
        id,
        error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
      });
    }
    return;
  }

  sendResponse({
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  });
});
