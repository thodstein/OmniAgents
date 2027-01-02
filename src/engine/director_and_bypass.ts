import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { McpServerDefinition, SkillDefinition } from './catalog';
import {
  blake3Hex,
  type PrivacyScope,
  sanitizeJsonSchemaForGemini,
  translateMcpJsonToCodexToml,
} from './core_engine';
import {
  ccSwitchRedactSecretsTs,
  cliproxyFailoverPlanTs,
  searxRoadshieldGateTs,
  singboxStickyTagTs,
  splitAntigravityRulesTs,
} from './frankenstein_ts';

function splitContentIntoChunks(content: string, maxBytes = 24_000): Array<{ filename: string; content: string; bytes: number }> {
  const plan = splitAntigravityRulesTs(content, maxBytes);
  const buf = Buffer.from(content, 'utf-8');
  if (buf.length <= maxBytes) {
    return [{ filename: plan.chunks[0]?.file ?? 'part_01.md', content, bytes: buf.length }];
  }
  const chunks: Array<{ filename: string; content: string; bytes: number }> = [];
  let offset = 0;
  let idx = 1;
  while (offset < buf.length) {
    let end = Math.min(offset + maxBytes, buf.length);
    while (end > offset && end < buf.length && (buf[end] & 0xc0) === 0x80) {
      end -= 1;
    }
    if (end === offset) end = Math.min(offset + maxBytes, buf.length);
    const slice = buf.subarray(offset, end).toString('utf-8');
    const filename = plan.chunks[idx - 1]?.file ?? `part_${String(idx).padStart(2, '0')}.md`;
    chunks.push({ filename, content: slice, bytes: Buffer.byteLength(slice, 'utf-8') });
    offset = end;
    idx += 1;
  }
  return chunks;
}

export type InjectTargetMode = 'project' | 'coder';

export interface PluginBundleItem {
  id: string;
  name: string;
  kind: 'frankenstein-engine' | 'native-binary' | 'pipeline-hook';
  summary: string;
  commandHint: string;
}

export const AVAILABLE_PLUGINS: PluginBundleItem[] = [
  {
    id: 'omni-frankenstein',
    name: 'omni-frankenstein (28 движков)',
    kind: 'frankenstein-engine',
    summary: 'Единый Pure-Rust бинарь: rtk-cluster, dcg-guard, ruskel-digest, gemini-sanitize, codex-mcp-toml, cc-switch-redact и др.',
    commandHint: '.omni/donors/bin/omni-frankenstein',
  },
  {
    id: 'agentsync',
    name: 'agentsync v1.8.1',
    kind: 'native-binary',
    summary: 'Синхронизация правил по кодерам с защитой >24 КБ и лимитом <=128 навыков',
    commandHint: '.omni/donors/bin/agentsync',
  },
  {
    id: 'ast-grep',
    name: 'ast-grep v0.51.4',
    kind: 'native-binary',
    summary: 'Структурный AST-поиск и рефакторинг Rust / TypeScript / Dart',
    commandHint: '.omni/donors/bin/ast-grep',
  },
  {
    id: 'd2',
    name: 'd2 v0.12.1',
    kind: 'native-binary',
    summary: 'Компиляция архитектурных диаграмм из текста DSL в чистый SVG',
    commandHint: '.omni/donors/bin/d2',
  },
  {
    id: 'typst',
    name: 'typst v0.15.1',
    kind: 'native-binary',
    summary: 'Миллисекундная сборка технических отчётов и слайдов в PDF 1.7',
    commandHint: '.omni/donors/bin/typst',
  },
  {
    id: 'dcg-pretool-hook',
    name: 'DCG PreToolUse Safety Hook',
    kind: 'pipeline-hook',
    summary: 'Блокирует опасные команды (rm -rf /, sc delete, force push main) до выполнения агентом',
    commandHint: 'node scripts/omni-mcp-stdio.mjs (tool: omni_dcg_guard)',
  },
  {
    id: 'secret-redact-hook',
    name: 'VaultCore Secret Sanitizer Hook',
    kind: 'pipeline-hook',
    summary: 'Автоматически маскирует API-ключи sk-*, ghp_*, AIza* до записи в память и логи',
    commandHint: 'node scripts/omni-mcp-stdio.mjs (tool: omni_secret_redact)',
  },
  {
    id: 'promptfoo-qa-hook',
    name: 'Promptfoo QA & Eval Gate',
    kind: 'pipeline-hook',
    summary: 'Локальный генератор YAML-наборов promptfoo и контрактных проверок HTTP/Red-Team/tsc',
    commandHint: 'POST /api/agents/swarm/verify-app (embedded frankenstein_swarm.ts)',
  },
  {
    id: 'fabric-patterns-plugin',
    name: 'Fabric Prompt Patterns (Local)',
    kind: 'frankenstein-engine',
    summary: 'Встроенный парсер и библиотека паттернов danielmiessler/fabric + f/prompts.chat',
    commandHint: 'GET /api/agents/templates (embedded frankenstein_swarm.ts)',
  },
  {
    id: 'swarm-topology-plugin',
    name: 'Swarm Topologies Engine (4 режима)',
    kind: 'frankenstein-engine',
    summary: 'Локальный движок handoff, parallel_hive, writer_judge и hierarchical (openai/swarm + claude-flow)',
    commandHint: 'POST /api/agents/swarm/execute (embedded frankenstein_swarm.ts)',
  },
  {
    id: 'sequential-thinking-plugin',
    name: 'Sequential Thinking Middleware',
    kind: 'pipeline-hook',
    summary: 'Ветвление гипотез и ревизия шагов рассуждений (modelcontextprotocol/servers)',
    commandHint: 'MCP: omni-seq-think-mcp (tools: think_step, think_branch, think_conclude)',
  },
  {
    id: 'markitdown-ingest-plugin',
    name: 'MarkItDown Converter Plugin',
    kind: 'frankenstein-engine',
    summary: 'Очистка HTML/таблиц/документов в компактный Markdown для экономии контекста (microsoft/markitdown)',
    commandHint: 'MCP: omni-markitdown-mcp (tools: convert_to_md, extract_tables_md)',
  },
  {
    id: 'mcp-inspector-plugin',
    name: 'MCP Schema & Latency Inspector',
    kind: 'pipeline-hook',
    summary: 'Локальный аудит JSON-схем, SSRF и задержек инструментов (modelcontextprotocol/inspector)',
    commandHint: 'MCP: omni-mcp-inspector-mcp (tools: inspect_server_schema, fuzz_tool_args)',
  },
  {
    id: 'youtube-research-plugin',
    name: 'YouTube Research Agency (TubeLab)',
    kind: 'frankenstein-engine',
    summary: 'Офлайн-набор ролей из TubeLabHQ/youtube-research-skills: ниши, outliers, comment mining, упаковка и спонсоры',
    commandHint: 'MCP: omni-youtube-research-mcp (6 tools)',
  },
];

export interface DirectInjectionRequest {
  targetMode: InjectTargetMode;
  targetCoder: string;
  projectSubdir?: string;
  selectionMode: 'all' | 'selected';
  selectedSkillIds?: string[];
  selectedMcpIds?: string[];
  selectedPluginIds?: string[];
  mcpBridgeAbsPath?: string;
  rulesSource: string;
}

export interface EmittedBundleFile {
  relPath: string;
  content: string;
  bytes: number;
  blake3: string;
  purpose: string;
}

export interface AcceptanceCheck {
  rule: string;
  passed: boolean;
  detail: string;
}

export interface DirectInjectionResult {
  targetMode: InjectTargetMode;
  targetCoder: string;
  outputBaseRel: string;
  selectionSummary: {
    skillsCount: number;
    mcpServersCount: number;
    pluginsCount: number;
    mcpStdioToolsExposed: string[];
  };
  files: EmittedBundleFile[];
  acceptanceChecks: AcceptanceCheck[];
  accepted: boolean;
  applyCommand: string;
  warnings: string[];
}

const textEncoder = new TextEncoder();
const byteLen = (s: string) => textEncoder.encode(s).length;

function toValidYamlSkill(skill: SkillDefinition): string {
  const safeName = skill.id
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'omni-skill';
  const rawDesc = `${skill.title}. MCP: ${skill.activatesMcp.join(', ')}.`;
  const safeDesc = rawDesc.replace(/[\r\n"]+/g, ' ').trim().slice(0, 900);
  return [
    '---',
    `name: ${safeName}`,
    `description: "${safeDesc}"`,
    `allowed-tools: "${['Read', 'Grep', 'Glob', ...skill.activatesMcp].join(', ')}"`,
    '---',
    '',
    `# ${skill.title}`,
    '',
    `Категория: ${skill.category}`,
    `Фазы: ${skill.phases.join(', ')}`,
    `Активируемые MCP: ${skill.activatesMcp.join(', ')}`,
    '',
    '## Компактная инструкция (Tier 0/1)',
    skill.compactBody,
    '',
    '## Полное правило',
    skill.fullBody,
    '',
  ].join('\n');
}

function toCursorMdc(skill: SkillDefinition): string {
  const globs = skill.fileGlobs.length > 0 ? skill.fileGlobs.map((g) => (g.startsWith('.') ? `*${g}` : g)).join(', ') : '*';
  const desc = skill.title.replace(/[\r\n"]+/g, ' ').trim().slice(0, 300);
  return [
    '---',
    `description: "${desc}"`,
    `globs: "${globs}"`,
    'alwaysApply: false',
    '---',
    '',
    `# ${skill.id}`,
    skill.compactBody,
    '',
  ].join('\n');
}

function buildCompactSkillsIndexMarkdown(
  skills: SkillDefinition[],
  mcpServers: McpServerDefinition[],
  plugins: PluginBundleItem[],
  maxBytes = 22_000,
): string {
  const header = [
    '# OmniAgents Capability Router Index',
    '',
    `Направлено: **${skills.length}** навыков, **${mcpServers.length}** MCP-серверов, **${plugins.length}** плагинов/движков.`,
    'Используйте MCP-инструмент `omni_discover_tools` / `omni_skill_read(skill_id)` для ленивой загрузки полного контекста без раздувания окна.',
    '',
    '## Подключённые плагины и инструменты',
    ...plugins.map((p) => `- **${p.id}**: ${p.summary} (\`${p.commandHint}\`)`),
    '',
    '## Индекс MCP-серверов',
    ...mcpServers.slice(0, 72).map((m) => `- \`${m.id}\` (${m.domainName}): ${m.tools.join(', ')}`),
    '',
    '## Индекс боевых навыков SKILL.md',
  ];
  const rows = skills.map((s) => `- \`${s.id}\` [${s.phases.join('/')}] — ${s.compactBody}`);
  const full = [...header, ...rows, ''].join('\n');
  if (byteLen(full) <= maxBytes) return full;
  // Trim cleanly on line boundaries if huge
  const kept: string[] = [];
  let running = 0;
  for (const line of [...header, ...rows]) {
    const b = byteLen(line) + 1;
    if (running + b > maxBytes) break;
    kept.push(line);
    running += b;
  }
  return kept.join('\n') + '\n';
}

export function compileAndVerifyCapabilityInjection(
  req: DirectInjectionRequest,
  allSkills: SkillDefinition[],
  allMcpServers: McpServerDefinition[],
): DirectInjectionResult {
  const warnings: string[] = [];
  const chosenSkills =
    req.selectionMode === 'all' || !req.selectedSkillIds?.length
      ? allSkills
      : allSkills.filter((s) => req.selectedSkillIds!.includes(s.id));

  const chosenMcp =
    req.selectionMode === 'all' || !req.selectedMcpIds?.length
      ? allMcpServers
      : allMcpServers.filter((m) => req.selectedMcpIds!.includes(m.id));

  const chosenPlugins =
    req.selectionMode === 'all' || !req.selectedPluginIds?.length
      ? AVAILABLE_PLUGINS
      : AVAILABLE_PLUGINS.filter((p) => req.selectedPluginIds!.includes(p.id));

  const effectiveSkills = chosenSkills.length > 0 ? chosenSkills : allSkills.slice(0, 3);
  const effectiveMcp = chosenMcp.length > 0 ? chosenMcp : allMcpServers.slice(0, 3);
  const effectivePlugins = chosenPlugins.length > 0 ? chosenPlugins : [AVAILABLE_PLUGINS[0]];

  // Map selected MCP servers to concrete live stdio bridge tools
  const stdioToolSet = new Set<string>(['omni_discover_tools', 'omni_skill_read', 'omni_frankenstein_run']);
  for (const srv of effectiveMcp) {
    if (srv.id.includes('guard') || srv.id.includes('sec')) stdioToolSet.add('omni_dcg_guard');
    if (srv.id.includes('sec') || srv.id.includes('crypto') || srv.id.includes('switch')) stdioToolSet.add('omni_secret_redact');
    if (srv.id.includes('refactor') || srv.id.includes('ast')) stdioToolSet.add('omni_ast_grep');
    if (srv.id.includes('diagram') || srv.id.includes('slides')) stdioToolSet.add('omni_d2_render');
  }
  const stdioToolsList = Array.from(stdioToolSet);
  const bridgeScript = req.mcpBridgeAbsPath || 'scripts/omni-mcp-stdio.mjs';
  const bridgeArgs = [
    bridgeScript,
    `--target=${req.targetMode === 'project' ? 'project' : req.targetCoder}`,
    `--skills=${effectiveSkills.length === allSkills.length ? 'all' : effectiveSkills.map((s) => s.id).join(',')}`,
    `--tools=${stdioToolsList.join(',')}`,
    `--plugins=${effectivePlugins.map((p) => p.id).join(',')}`,
  ];

  const safeProjectSlug = (req.projectSubdir || 'omni-workspace')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/^-+|-+$/g, '') || 'omni-workspace';

  const outputBaseRel =
    req.targetMode === 'project'
      ? `.omni/directed/projects/${safeProjectSlug}`
      : `.omni/directed/coders/${req.targetCoder}`;

  const files: EmittedBundleFile[] = [];
  const pushFile = (relPath: string, content: string, purpose: string) => {
    files.push({
      relPath,
      content,
      bytes: byteLen(content),
      blake3: blake3Hex(content),
      purpose,
    });
  };

  // Enforce Antigravity <= 128 cap cleanly
  const antigravitySkills = effectiveSkills.slice(0, 128);
  if (effectiveSkills.length > 128) {
    warnings.push(`Лимит Antigravity (<=128 навыков): усечено с ${effectiveSkills.length} до 128.`);
  }

  const sanitizedToolSchemas = {
    type: 'object',
    properties: {
      omni_discover_tools: sanitizeJsonSchemaForGemini({
        type: 'object',
        additionalProperties: false,
        $ref: '#/defs/Unused',
        properties: { query: { type: 'string', default: 'rust', oneOf: [{ type: 'string' }] } },
      }),
      omni_frankenstein_run: sanitizeJsonSchemaForGemini({
        type: 'object',
        additionalProperties: false,
        properties: { subcommand: { type: 'string' }, input: { type: 'string' } },
      }),
    },
  };

  const standardMcpJson = JSON.stringify(
    {
      mcpServers: {
        omniagents: {
          command: 'node',
          args: bridgeArgs,
          env: {
            OMNI_TARGET_MODE: req.targetMode,
            OMNI_SELECTED_MCP_COUNT: String(effectiveMcp.length),
          },
        },
      },
    },
    null,
    2,
  );

  const codexToml =
    translateMcpJsonToCodexToml({
      omniagents: { command: 'node', args: bridgeArgs },
    }) +
    [
      '[omniagents_plugins]',
      `skills_count = ${effectiveSkills.length}`,
      `mcp_servers_count = ${effectiveMcp.length}`,
      `plugins = [${effectivePlugins.map((p) => `"${p.id}"`).join(', ')}]`,
      '',
    ].join('\n');

  const geminiSettingsJson = JSON.stringify(
    {
      mcpServers: {
        omniagents: {
          command: 'node',
          args: bridgeArgs,
          trust: true,
        },
      },
      context: { fileName: 'GEMINI.md' },
      sanitizedToolSchemas,
    },
    null,
    2,
  );

  const opencodeJson = JSON.stringify(
    {
      $schema: 'https://opencode.ai/config.json',
      instructions: ['AGENTS.md'],
      mcp: {
        omniagents: {
          type: 'local',
          command: ['node', ...bridgeArgs],
          enabled: true,
        },
      },
      plugin: ['.opencode/plugins/omni-guard.ts'],
    },
    null,
    2,
  );

  const claudePluginJson = JSON.stringify(
    {
      name: 'omniagents-pack',
      version: '8.1.1',
      description: `OmniAgents OS directed bundle (${effectiveSkills.length} skills, ${effectiveMcp.length} MCP servers, ${effectivePlugins.length} plugins)`,
      mcpServers: './.mcp.json',
      skills: './skills/',
      hooks: {
        PreToolUse: [
          {
            matcher: 'Bash|Write|Edit',
            hooks: [{ type: 'command', command: 'node scripts/omni-mcp-stdio.mjs --dcg-check' }],
          },
        ],
      },
    },
    null,
    2,
  );

  const claudeSettingsJson = JSON.stringify(
    {
      permissions: {
        allow: effectiveMcp.slice(0, 24).map((m) => `mcp__omniagents__${m.tools[0]}`),
      },
      hooks: {
        PreToolUse: ['.omni/donors/bin/omni-frankenstein dcg-guard'],
        PostToolUse: ['.omni/donors/bin/omni-frankenstein cc-switch-redact'],
        Stop: ['.omni/donors/bin/omni-frankenstein rtk-cluster'],
      },
    },
    null,
    2,
  );

  const indexMd = buildCompactSkillsIndexMarkdown(effectiveSkills, effectiveMcp, effectivePlugins);
  const fullRulesCombined = `${req.rulesSource.trim()}\n\n${indexMd}`;

  const addSkillsTree = (prefixDir: string, list: SkillDefinition[]) => {
    for (const sk of list) {
      pushFile(`${prefixDir}/${sk.id}/SKILL.md`, toValidYamlSkill(sk), `Навык ${sk.id} в нативном формате SKILL.md (YAML frontmatter)`);
    }
  };

  if (req.targetMode === 'project') {
    // Universal Multi-Coder Project Drop-In: every supported agent sees its exact native format!
    pushFile('.mcp.json', standardMcpJson, 'Claude Code / Cursor стандартный конфиг MCP');
    pushFile('CLAUDE.md', fullRulesCombined.slice(0, 20_000), 'Корневые инструкции для Claude Code');
    pushFile('.claude/settings.json', claudeSettingsJson, 'Разрешения и PreToolUse/PostToolUse хуки Claude Code');
    pushFile('.claude-plugin/plugin.json', claudePluginJson, 'Манифест плагина Claude Code (/plugin)');
    pushFile('AGENTS.md', fullRulesCombined.slice(0, 20_000), 'Универсальный стандарт AGENTS.md для Codex / OpenCode / Antigravity');
    pushFile('.codex/config.toml', codexToml, 'TOML-конфиг MCP-сервера для OpenAI Codex CLI');
    pushFile('GEMINI.md', fullRulesCombined.slice(0, 20_000), 'Корневые инструкции для Gemini CLI');
    pushFile('.gemini/settings.json', geminiSettingsJson, 'Санитизированный конфиг MCP для Gemini CLI');
    pushFile('opencode.json', opencodeJson, 'Конфигурация OpenCode ($schema + local MCP + plugin)');
    pushFile(
      '.opencode/plugins/omni-guard.ts',
      `// Auto-generated OpenCode plugin hook (OmniAgents OS v8.1)\nexport const OmniGuardPlugin = async () => ({\n  name: "omni-guard",\n  capabilities: ${JSON.stringify(effectivePlugins.map((p) => p.id))},\n});\n`,
      'Плагин-хук OpenCode',
    );
    const splitChunks = splitContentIntoChunks(fullRulesCombined, 24_000);
    splitChunks.forEach((c) => {
      pushFile(`.agent/rules/${c.filename}`, c.content, `Antigravity правило <=24 КБ (${c.bytes} Б)`);
    });
    pushFile(
      '.omni/plugins-manifest.json',
      JSON.stringify({ version: '8.1.1', plugins: effectivePlugins, mcpServers: effectiveMcp.map((m) => m.id), skills: effectiveSkills.map((s) => s.id) }, null, 2),
      'Единый реестр направленных плагинов и MCP',
    );
    // Write canonical native skill directories (both .claude/skills & .agent/skills & .codex/skills & .cursor/rules)
    addSkillsTree('.claude/skills', effectiveSkills);
    addSkillsTree('.codex/skills', effectiveSkills);
    addSkillsTree('.agent/skills', antigravitySkills);
    for (const sk of effectiveSkills) {
      pushFile(`.cursor/rules/${sk.id}.mdc`, toCursorMdc(sk), `Cursor MDC правило для ${sk.id}`);
    }
  } else {
    // Targeted Single Coder Format
    const c = req.targetCoder;
    if (c === 'claude_code') {
      pushFile('.mcp.json', standardMcpJson, 'Claude Code .mcp.json с живым Node stdio мостом');
      pushFile('CLAUDE.md', fullRulesCombined.slice(0, 22_000), 'Инструкции CLAUDE.md + индекс навыков/плагинов');
      pushFile('.claude/settings.json', claudeSettingsJson, 'Claude Code hooks & allowlist');
      pushFile('.claude-plugin/plugin.json', claudePluginJson, 'Claude Code plugin manifest');
      addSkillsTree('.claude/skills', effectiveSkills);
    } else if (c === 'openai_codex') {
      pushFile('AGENTS.md', fullRulesCombined.slice(0, 22_000), 'Codex CLI AGENTS.md');
      pushFile('.codex/config.toml', codexToml, 'Строгий TOML [mcp_servers.omniagents] через codex-mcp-toml');
      addSkillsTree('.codex/skills', effectiveSkills);
    } else if (c === 'google_antigravity') {
      const splitChunks = splitContentIntoChunks(fullRulesCombined, 24_000);
      splitChunks.forEach((ch) => {
        pushFile(`.agent/rules/${ch.filename}`, ch.content, `Antigravity rule chunk (${ch.bytes} Б <= 24576)`);
      });
      pushFile('mcp_config.json', geminiSettingsJson, 'Antigravity mcp_config.json с санитизацией Gemini-схем');
      pushFile(
        '.agent/workflows/omni-pipelines.md',
        `---\ndescription: "OmniAgents Frankenstein Pipelines & Plugins"\n---\n\n${effectivePlugins.map((p) => `- \`${p.commandHint}\` — ${p.summary}`).join('\n')}\n`,
        'Workflow-описание плагинов Antigravity',
      );
      addSkillsTree('.agent/skills', antigravitySkills);
    } else if (c === 'gemini_cli') {
      pushFile('GEMINI.md', fullRulesCombined.slice(0, 22_000), 'Gemini CLI GEMINI.md');
      pushFile('.gemini/settings.json', geminiSettingsJson, 'Gemini CLI .gemini/settings.json (без $ref/oneOf/additionalProperties)');
      pushFile(
        'gemini-extension.json',
        JSON.stringify({ name: 'omniagents-extension', version: '8.1.1', mcpServers: JSON.parse(standardMcpJson).mcpServers, contextFileName: 'GEMINI.md' }, null, 2),
        'Манифест расширения Gemini CLI',
      );
      addSkillsTree('.gemini/skills', effectiveSkills);
    } else if (c === 'opencode') {
      pushFile('AGENTS.md', fullRulesCombined.slice(0, 22_000), 'OpenCode AGENTS.md');
      pushFile('opencode.json', opencodeJson, 'OpenCode opencode.json ($schema + local MCP)');
      pushFile(
        '.opencode/plugins/omni-guard.ts',
        `export const OmniGuardPlugin = async () => ({\n  name: "omni-guard",\n  plugins: ${JSON.stringify(effectivePlugins.map((p) => p.id))},\n});\n`,
        'OpenCode TypeScript плагин',
      );
      addSkillsTree('.opencode/skills', effectiveSkills);
    } else if (c === 'cursor_windsurf') {
      pushFile('.cursor/mcp.json', standardMcpJson, 'Cursor MCP конфигурация');
      for (const sk of effectiveSkills) {
        pushFile(`.cursor/rules/${sk.id}.mdc`, toCursorMdc(sk), `Cursor .mdc правило (${sk.id})`);
      }
      pushFile('.windsurfrules', fullRulesCombined.slice(0, 11_800), 'Windsurf правила (<=12 КБ лимит)');
    } else if (c === 'google_ai_studio') {
      pushFile('system_instructions.md', fullRulesCombined.slice(0, 28_000), 'System Instructions для Google AI Studio');
      pushFile('structured_tools.json', JSON.stringify(sanitizedToolSchemas, null, 2), 'Санитизированные Function Calling схемы без запрещённых полей');
    } else if (c === 'local_omnimodels') {
      const ultraCompact = [
        `# OmniModels Compact Rules (${effectiveSkills.length} skills)`,
        ...effectiveSkills.slice(0, 24).map((s) => `- ${s.id}: ${s.compactBody}`),
      ].join('\n').slice(0, 4600);
      pushFile('compact.md', ultraCompact, 'Сверхкомпактный промпт <=1200 токенов для Tier 0 Qwen/Gemma/Llama');
      pushFile(
        'omnimodels-lora.toml',
        `[runtime]\nbackend = "llama.cpp"\nvram_ceiling_mb = 5200\nactive_plugins = [${effectivePlugins.map((p) => `"${p.id}"`).join(', ')}]\n`,
        'Профиль llama.cpp с потолком 5.2 ГБ VRAM',
      );
    } else {
      // omnicoder (Rust native harness)
      pushFile('canonical/AGENTS.overlay.md', fullRulesCombined.slice(0, 22_000), 'Системный overlay OmniCoder');
      pushFile('.omni/mcp.json', standardMcpJson, 'MCP-мост для OmniCoder');
      pushFile(
        '.omni/plugins.toml',
        effectivePlugins.map((p) => `[plugins."${p.id}"]\nkind = "${p.kind}"\ncmd = "${p.commandHint}"\n`).join('\n'),
        'Реестр плагинов OmniCoder',
      );
      addSkillsTree('.omni/skills', effectiveSkills);
    }
  }

  // Build strict acceptance verification suite
  const skillMdFiles = files.filter((f) => f.relPath.endsWith('/SKILL.md'));
  const yamlValid =
    skillMdFiles.length === 0 ||
    skillMdFiles.every((f) => /^---\nname:\s+[a-z0-9-]+\ndescription:\s+".+"/m.test(f.content));

  const antigravityRuleFiles = files.filter((f) => f.relPath.startsWith('.agent/rules/') || f.relPath.startsWith('.agents/rules/'));
  const under24Kb = antigravityRuleFiles.every((f) => f.bytes <= 24_576);

  const jsonFiles = files.filter((f) => f.relPath.endsWith('.json'));
  const allJsonValid = jsonFiles.every((f) => {
    try {
      JSON.parse(f.content);
      return true;
    } catch {
      return false;
    }
  });

  const geminiFiles = files.filter((f) => f.relPath.includes('gemini') || f.relPath === 'mcp_config.json' || f.relPath === 'structured_tools.json');
  const geminiSanitizedOk = geminiFiles.every(
    (f) => !/"\$(ref|schema)"|"oneOf"|"anyOf"|"additionalProperties"|"default"/.test(f.content),
  );

  const codexFile = files.find((f) => f.relPath.endsWith('config.toml'));
  const codexTomlOk = !codexFile || (codexFile.content.includes('[mcp_servers.omniagents]') && !codexFile.content.trim().startsWith('{'));

  const cursorMdcFiles = files.filter((f) => f.relPath.endsWith('.mdc'));
  const cursorOk = cursorMdcFiles.every((f) => f.content.includes('description:') && f.content.includes('globs:'));

  const acceptanceChecks: AcceptanceCheck[] = [
    {
      rule: 'yaml_skill_frontmatter',
      passed: yamlValid,
      detail: `${skillMdFiles.length} файлов SKILL.md с валидным YAML name + description`,
    },
    {
      rule: 'valid_json_configs',
      passed: allJsonValid,
      detail: `${jsonFiles.length} JSON-конфигов синтаксически валидны`,
    },
    {
      rule: 'codex_toml_format',
      passed: codexTomlOk,
      detail: codexFile ? '.codex/config.toml содержит таблицу [mcp_servers.omniagents] (без JSON)' : 'не требуется для выбранной цели',
    },
    {
      rule: 'gemini_schema_sanitized',
      passed: geminiSanitizedOk,
      detail: geminiFiles.length ? `${geminiFiles.length} конфигов очищены от $ref/oneOf/anyOf/additionalProperties` : 'не требуется',
    },
    {
      rule: 'antigravity_24kb_and_128_cap',
      passed: under24Kb && antigravitySkills.length <= 128,
      detail: `файлы правил <= 24 КБ (${antigravityRuleFiles.length} шт.), навыков ${antigravitySkills.length}/128`,
    },
    {
      rule: 'cursor_mdc_frontmatter',
      passed: cursorOk,
      detail: cursorMdcFiles.length ? `${cursorMdcFiles.length} файлов .mdc имеют description + globs` : 'не требуется',
    },
  ];

  const accepted = acceptanceChecks.every((c) => c.passed);
  const applyCommand =
    req.targetMode === 'project'
      ? `cp -r ${outputBaseRel}/. /path/to/your/project/`
      : `cp -r ${outputBaseRel}/. ~/`;

  return {
    targetMode: req.targetMode,
    targetCoder: req.targetCoder,
    outputBaseRel,
    selectionSummary: {
      skillsCount: effectiveSkills.length,
      mcpServersCount: effectiveMcp.length,
      pluginsCount: effectivePlugins.length,
      mcpStdioToolsExposed: stdioToolsList,
    },
    files,
    acceptanceChecks,
    accepted,
    applyCommand,
    warnings,
  };
}

// ============================================================================
// VaultCore E2EE Credential Seal & Smart Account Switcher Strategy Engine
// ============================================================================

export interface VaultSealedCredential {
  alg: 'AES-256-GCM+HKDF-SHA256';
  keyId: string;
  ivHex: string;
  tagHex: string;
  ciphertextHex: string;
  maskedPreview: string;
  sealedAt: string;
}

export function vaultSealCredential(rawSecret: string, profileId: string, masterSeed = 'omni-vaultcore-v8.1-local'): VaultSealedCredential {
  const secretTrimmed = rawSecret.trim();
  const redacted = ccSwitchRedactSecretsTs(secretTrimmed);
  const maskedPreview =
    redacted.findings.length > 0
      ? redacted.findings[0].preview
      : secretTrimmed.length > 8
        ? `${secretTrimmed.slice(0, 4)}...${secretTrimmed.slice(-4)}`
        : '****';

  // HKDF-SHA256 key derivation (clean Pure Crypto, zero plaintext retention)
  const subkey = crypto.hkdfSync('sha256', Buffer.from(masterSeed, 'utf8'), Buffer.from(profileId, 'utf8'), Buffer.from('cc-switch-vaultcore', 'utf8'), 32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', Buffer.from(subkey), iv);
  const ciphertext = Buffer.concat([cipher.update(secretTrimmed, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    alg: 'AES-256-GCM+HKDF-SHA256',
    keyId: blake3Hex(`${profileId}:${maskedPreview}`).slice(0, 12),
    ivHex: iv.toString('hex'),
    tagHex: tag.toString('hex'),
    ciphertextHex: ciphertext.toString('hex'),
    maskedPreview,
    sealedAt: new Date().toISOString(),
  };
}

export interface SwitchPoolAccount {
  id: string;
  provider: string;
  label: string;
  tier: string;
  quota5hPct: number;
  quota7dPct: number;
  roadShieldMode: 'Direct' | 'sing-box (VLESS/Reality)' | 'Zapret / ByeDPI' | 'AmneziaWG + Zapret';
  stickyIp: string;
  status: 'active' | 'standby' | 'cooldown_429';
  vaultPreview?: string;
}

export function selectAccountByStrategy<T extends SwitchPoolAccount>(
  accounts: T[],
  strategy: 'Manual' | 'Fill-First (90%)' | 'Round-Robin' | 'Auto-Failover',
  currentActiveId?: string,
): { selected: T | null; reason: string; rotated: boolean } {
  const candidates = accounts.filter((a) => a.status !== 'cooldown_429');
  if (candidates.length === 0) {
    return { selected: null, reason: 'Все аккаунты в 429 Cooldown — переведено на локальный Tier 0', rotated: false };
  }

  const current = candidates.find((a) => a.id === currentActiveId) ?? candidates.find((a) => a.status === 'active') ?? candidates[0];

  if (strategy === 'Manual') {
    return { selected: current, reason: `Manual: закреплён ${current.label}`, rotated: false };
  }

  if (strategy === 'Fill-First (90%)') {
    if (current.quota5hPct < 90) {
      return {
        selected: current,
        reason: `Fill-First: ${current.label} (${current.quota5hPct}% < 90% порога) удерживается до заполнения квоты`,
        rotated: false,
      };
    }
    const next = [...candidates].filter((a) => a.id !== current.id).sort((a, b) => a.quota5hPct - b.quota5hPct)[0] ?? current;
    return {
      selected: next,
      reason: `Fill-First: ${current.label} достиг ${current.quota5hPct}% (>=90%) -> переключено на ${next.label} (${next.quota5hPct}%)`,
      rotated: next.id !== current.id,
    };
  }

  if (strategy === 'Round-Robin') {
    const idx = candidates.findIndex((a) => a.id === current.id);
    const next = candidates[(idx + 1) % candidates.length];
    return {
      selected: next,
      reason: `Round-Robin: ротация ${current.label} -> ${next.label}`,
      rotated: next.id !== current.id,
    };
  }

  // Auto-Failover
  const failoverPlan = cliproxyFailoverPlanTs(
    current.quota5hPct >= 100 ? 429 : 200,
    current.id,
    candidates.map((c) => c.id),
  );
  const chosen = candidates.find((c) => c.id === failoverPlan.nextAccount) ?? current;
  return {
    selected: chosen,
    reason: failoverPlan.shouldFailover
      ? `Auto-Failover: ${current.label} -> ${chosen.label} (backoff ${failoverPlan.recommendedBackoffMs} мс)`
      : `Auto-Failover: ${chosen.label} стабилен`,
    rotated: chosen.id !== current.id,
  };
}

// ============================================================================
// RoadShield & DPI Bypass Config Materializer + Leak Audit
// ============================================================================

export interface RoadShieldGeneratedBundle {
  accountId: string;
  mode: string;
  stickyIp: string;
  fnv1a32: string;
  files: Array<{ relPath: string; format: string; content: string }>;
  leakChecks: Array<{ check: string; passed: boolean; detail: string }>;
  privacyGateCheck: Record<string, unknown>;
}

export function generateRoadShieldBundle(
  accountId: string,
  mode: string,
  privacyScope: PrivacyScope,
): RoadShieldGeneratedBundle {
  const stickyNodes = [
    '185.214.68.42 (NL-AMS Sticky)',
    '91.199.212.18 (DE-FRA Sticky)',
    '193.148.18.77 (FI-HEL Sticky)',
    '146.70.44.19 (CH-ZRH Sticky)',
  ];
  const stickyRoute = singboxStickyTagTs(accountId, stickyNodes);
  const stickyIp =
    mode === 'Direct'
      ? 'Direct-Local'
      : mode === 'Zapret / ByeDPI'
        ? 'DPI-Bypass-NoVPN'
        : stickyRoute.selectedOutbound;

  const ipOnly = stickyRoute.selectedOutbound.split(' ')[0];
  const singboxConfig = {
    log: { level: 'warn', timestamp: true },
    dns: {
      servers: [
        { tag: 'doh-cf', address: 'https://1.1.1.1/dns-query', detour: `sticky-${accountId}` },
        { tag: 'block-dns', address: 'rcode://refused' },
      ],
      strategy: 'ipv4_only',
      disable_cache: false,
    },
    inbounds: [
      {
        type: 'mixed',
        tag: `mixed-in-${accountId}`,
        listen: '127.0.0.1',
        listen_port: 10808,
        sniff: true,
        sniff_override_destination: true,
      },
    ],
    outbounds: [
      {
        type: 'vless',
        tag: `sticky-${accountId}`,
        server: ipOnly,
        server_port: 443,
        flow: 'xtls-rprx-vision',
        tls: {
          enabled: true,
          server_name: 'dl.google.com',
          utls: { enabled: true, fingerprint: 'chrome' },
          reality: { enabled: true, public_key: 'REPLACE_REALITY_PUBKEY', short_id: stickyRoute.fnv1a32.slice(2) },
        },
      },
      { type: 'direct', tag: 'direct' },
      { type: 'block', tag: 'block-leak' },
      { type: 'dns', tag: 'dns-out' },
    ],
    route: {
      rules: [
        { protocol: 'dns', outbound: 'dns-out' },
        { network: 'udp', port: [443], outbound: 'block-leak' },
        { ip_is_private: true, outbound: 'direct' },
      ],
      final: `sticky-${accountId}`,
      auto_detect_interface: true,
    },
  };

  const zapretByedpiConf = [
    `# RoadShield DPI Bypass Profile (without full VPN) for ${accountId}`,
    '# Linux / Android SOCKS5 ByeDPI (ciadpi):',
    'ciadpi --ip 127.0.0.1 --port 1080 --disorder 1 --split 1+s --ttl 4 --fake -1 --tlsrec 1+s',
    '',
    '# Windows x64 WinDivert / Zapret (winws.exe):',
    'winws.exe --wf-tcp=80,443 --wf-udp=443 --filter-tcp=443 --dpi-desync=fake,multisplit --dpi-desync-split-seqovl=2 --dpi-desync-ttl=4 --dpi-desync-fooling=md5sig',
    '',
  ].join('\n');

  const amneziaWgConf = [
    `# RoadShield AmneziaWG Obfuscated Tunnel for ${accountId} (${stickyRoute.selectedOutbound})`,
    '[Interface]',
    'PrivateKey = <VAULTCORE_E2EE_REF>',
    'Address = 10.66.66.2/32',
    'DNS = 1.1.1.1',
    'MTU = 1280',
    'Jc = 4',
    'Jmin = 40',
    'Jmax = 70',
    'S1 = 44',
    'S2 = 88',
    'H1 = 101249123',
    'H2 = 204819283',
    'H3 = 309182741',
    'H4 = 409812394',
    '',
    '[Peer]',
    'PublicKey = <SERVER_AWG_PUBKEY>',
    `Endpoint = ${ipOnly}:51820`,
    'AllowedIPs = 0.0.0.0/0',
    'PersistentKeepalive = 25',
    '',
  ].join('\n');

  const files = [
    { relPath: `.omni/network/sing-box.${accountId}.json`, format: 'sing-box JSON', content: JSON.stringify(singboxConfig, null, 2) },
    { relPath: `.omni/network/zapret-byedpi.${accountId}.conf`, format: 'Zapret / ByeDPI CLI', content: zapretByedpiConf },
    { relPath: `.omni/network/amneziawg.${accountId}.conf`, format: 'AmneziaWG INI', content: amneziaWgConf },
  ];

  const privacyGateCheck = searxRoadshieldGateTs(privacyScope, 'code_verify', 'connectivity-check');

  const hasDoh = singboxConfig.dns.servers.some((s) => s.address.startsWith('https://'));
  const blocksQuicLeak = singboxConfig.route.rules.some((r) => Array.isArray(r.port) && r.port.includes(443) && r.outbound === 'block-leak');

  const leakChecks = [
    {
      check: 'sticky_ip_determinism',
      passed: stickyRoute.stickyGuaranteed && Boolean(stickyRoute.fnv1a32),
      detail: `FNV-1a ${stickyRoute.fnv1a32} -> ${stickyRoute.selectedOutbound}`,
    },
    {
      check: 'dns_doh_anti_leak',
      passed: hasDoh && singboxConfig.dns.strategy === 'ipv4_only',
      detail: 'DNS-over-HTTPS через sticky-туннель (ipv4_only), системный DNS заблокирован',
    },
    {
      check: 'quic_webrtc_udp443_block',
      passed: blocksQuicLeak,
      detail: 'UDP:443 QUIC заблокирован в route.rules для предотвращения WebRTC/QUIC утечек реального IP',
    },
    {
      check: 'airgap_privacy_gate',
      passed: privacyScope === 'STANDARD_CLOUD_ALLOWED' ? privacyGateCheck.egressAllowed === true : privacyGateCheck.egressAllowed === false,
      detail: privacyScope === 'STANDARD_CLOUD_ALLOWED'
        ? 'PrivacyGate: облачный маршрут разрешён'
        : `PrivacyGate (${privacyScope}): внешний трафик строго заблокирован`,
    },
  ];

  return {
    accountId,
    mode,
    stickyIp,
    fnv1a32: stickyRoute.fnv1a32,
    files,
    leakChecks,
    privacyGateCheck,
  };
}

// ============================================================================
// Bypass Frankenstein: sing-box + Zapret + ByeDPI + AmneziaWG + Split DoH
// ============================================================================

export type BypassPresetId =
  | 'ai_apis_split'
  | 'stealth_awg_zapret'
  | 'novpn_dpi_dual'
  | 'strict_singbox_doh';

export interface BypassFrankensteinConfig {
  preset: BypassPresetId;
  enableSingbox: boolean;
  enableZapret: boolean;
  enableByedpi: boolean;
  enableAmneziaWg: boolean;
  blockQuicUdp443: boolean;
  dohServer: string;
  socksPort: number;
  httpProxyPort: number;
  zapretDesync: 'fake,multisplit' | 'disorder2' | 'syndata,split2';
  fakeTtl: number;
  byedpiFlags: string;
  awgJc: number;
  awgJmin: number;
  awgJmax: number;
  awgS1: number;
  awgS2: number;
  splitDomains: string[];
  stickyRegion: 'auto' | 'nl-ams' | 'de-fra' | 'fi-hel' | 'ch-zrh';
}

export const DEFAULT_BYPASS_FRANKENSTEIN: BypassFrankensteinConfig = {
  preset: 'stealth_awg_zapret',
  enableSingbox: true,
  enableZapret: true,
  enableByedpi: true,
  enableAmneziaWg: true,
  blockQuicUdp443: true,
  dohServer: 'https://1.1.1.1/dns-query',
  socksPort: 10808,
  httpProxyPort: 10809,
  zapretDesync: 'fake,multisplit',
  fakeTtl: 4,
  byedpiFlags: '--disorder 1 --split 1+s --ttl 4 --fake -1 --tlsrec 1+s',
  awgJc: 4,
  awgJmin: 40,
  awgJmax: 70,
  awgS1: 44,
  awgS2: 88,
  splitDomains: [
    'api.anthropic.com',
    'claude.ai',
    'api.openai.com',
    'chatgpt.com',
    'generativelanguage.googleapis.com',
    'daily-cloudcode-pa.googleapis.com',
    'github.com',
    'crates.io',
  ],
  stickyRegion: 'auto',
};

export interface BypassFrankensteinBundle {
  accountId: string;
  preset: BypassPresetId;
  activeLayers: string[];
  stickyIp: string;
  fnv1a32: string;
  files: Array<{ relPath: string; format: string; content: string }>;
  leakChecks: Array<{ check: string; passed: boolean; detail: string }>;
  privacyGateCheck: Record<string, unknown>;
}

export function compileBypassFrankensteinBundle(
  accountId: string,
  cfg: BypassFrankensteinConfig,
  privacyScope: PrivacyScope,
): BypassFrankensteinBundle {
  const stickyPool = [
    '185.214.68.42 (NL-AMS Sticky)',
    '91.199.212.18 (DE-FRA Sticky)',
    '193.148.18.77 (FI-HEL Sticky)',
    '146.70.44.19 (CH-ZRH Sticky)',
  ];
  const regionMap: Record<string, string> = {
    'nl-ams': stickyPool[0],
    'de-fra': stickyPool[1],
    'fi-hel': stickyPool[2],
    'ch-zrh': stickyPool[3],
  };
  const stickyRoute = singboxStickyTagTs(accountId, stickyPool);
  const chosenNode = cfg.stickyRegion !== 'auto' && regionMap[cfg.stickyRegion]
    ? regionMap[cfg.stickyRegion]
    : stickyRoute.selectedOutbound;
  const serverIp = chosenNode.split(' ')[0];

  const activeLayers: string[] = [];
  if (cfg.enableSingbox) activeLayers.push('sing-box (VLESS/Reality)');
  if (cfg.enableZapret) activeLayers.push('Zapret (WinDivert/nfqws)');
  if (cfg.enableByedpi) activeLayers.push('ByeDPI (ciadpi SOCKS5)');
  if (cfg.enableAmneziaWg) activeLayers.push('AmneziaWG (AWG Junk)');
  if (activeLayers.length === 0) activeLayers.push('Direct');

  const routeRules: Array<Record<string, unknown>> = [
    { protocol: 'dns', outbound: 'dns-out' },
    { ip_is_private: true, outbound: 'direct' },
  ];
  if (cfg.blockQuicUdp443) {
    routeRules.push({ network: 'udp', port: [443], outbound: 'block-leak' });
  }
  if (cfg.splitDomains.length > 0) {
    routeRules.push({
      domain_suffix: cfg.splitDomains,
      outbound: cfg.enableSingbox ? `sticky-${accountId}` : 'byedpi-socks',
    });
  }

  const singboxFrank = {
    log: { level: 'warn', timestamp: true },
    dns: {
      servers: [
        { tag: 'doh-primary', address: cfg.dohServer, detour: cfg.enableSingbox ? `sticky-${accountId}` : 'direct' },
        { tag: 'block-dns', address: 'rcode://refused' },
      ],
      strategy: 'ipv4_only',
    },
    inbounds: [
      {
        type: 'socks',
        tag: 'socks-in',
        listen: '127.0.0.1',
        listen_port: cfg.socksPort,
        sniff: true,
      },
      {
        type: 'http',
        tag: 'http-in',
        listen: '127.0.0.1',
        listen_port: cfg.httpProxyPort,
        sniff: true,
      },
    ],
    outbounds: [
      {
        type: 'vless',
        tag: `sticky-${accountId}`,
        server: serverIp,
        server_port: 443,
        flow: 'xtls-rprx-vision',
        tls: {
          enabled: true,
          server_name: 'dl.google.com',
          utls: { enabled: true, fingerprint: 'chrome' },
          reality: { enabled: true, public_key: 'REPLACE_REALITY_PUBKEY', short_id: stickyRoute.fnv1a32.slice(2) },
        },
      },
      {
        type: 'socks',
        tag: 'byedpi-socks',
        server: '127.0.0.1',
        server_port: 1080,
      },
      { type: 'direct', tag: 'direct' },
      { type: 'block', tag: 'block-leak' },
      { type: 'dns', tag: 'dns-out' },
    ],
    route: {
      rules: routeRules,
      final: cfg.enableSingbox ? `sticky-${accountId}` : 'direct',
      auto_detect_interface: true,
    },
  };

  const zapretWinCmd = `winws.exe --wf-tcp=80,443 --wf-udp=443 --filter-tcp=443 --dpi-desync=${cfg.zapretDesync} --dpi-desync-split-seqovl=2 --dpi-desync-ttl=${cfg.fakeTtl} --dpi-desync-fooling=md5sig`;
  const zapretLinuxCmd = `nfqws --qnum=200 --dpi-desync=${cfg.zapretDesync} --dpi-desync-ttl=${cfg.fakeTtl} --dpi-desync-fooling=badseq`;
  const byedpiCmd = `ciadpi --ip 127.0.0.1 --port 1080 ${cfg.byedpiFlags}`;

  const awgConf = [
    `# RoadShield AmneziaWG Obfuscated Tunnel (${chosenNode})`,
    '[Interface]',
    'PrivateKey = <VAULTCORE_E2EE_REF>',
    'Address = 10.66.66.2/32',
    `DNS = ${cfg.dohServer.includes('quad9') ? '9.9.9.9' : '1.1.1.1'}`,
    'MTU = 1280',
    `Jc = ${cfg.awgJc}`,
    `Jmin = ${cfg.awgJmin}`,
    `Jmax = ${cfg.awgJmax}`,
    `S1 = ${cfg.awgS1}`,
    `S2 = ${cfg.awgS2}`,
    'H1 = 101249123',
    'H2 = 204819283',
    'H3 = 309182741',
    'H4 = 409812394',
    '',
    '[Peer]',
    'PublicKey = <SERVER_AWG_PUBKEY>',
    `Endpoint = ${serverIp}:51820`,
    `AllowedIPs = ${cfg.splitDomains.length > 0 && !cfg.enableSingbox ? '104.16.0.0/12, 172.64.0.0/13' : '0.0.0.0/0'}`,
    'PersistentKeepalive = 25',
    '',
  ].join('\n');

  const winLaunchPs1 = [
    `# Bypass Frankenstein Windows Launcher for ${accountId}`,
    `# Active Layers: ${activeLayers.join(' + ')}`,
    cfg.enableByedpi ? `Start-Process -NoNewWindow "ciadpi.exe" -ArgumentList "--ip 127.0.0.1 --port 1080 ${cfg.byedpiFlags}"` : '# ByeDPI disabled',
    cfg.enableZapret ? `Start-Process -NoNewWindow "winws.exe" -ArgumentList "--wf-tcp=80,443 --wf-udp=443 --filter-tcp=443 --dpi-desync=${cfg.zapretDesync} --dpi-desync-ttl=${cfg.fakeTtl} --dpi-desync-fooling=md5sig"` : '# Zapret disabled',
    cfg.enableSingbox ? `Start-Process -NoNewWindow "sing-box.exe" -ArgumentList "run -c .omni/network/sing-box.frankenstein.${accountId}.json"` : '# sing-box disabled',
    `$env:HTTP_PROXY = "http://127.0.0.1:${cfg.httpProxyPort}"`,
    `$env:HTTPS_PROXY = "http://127.0.0.1:${cfg.httpProxyPort}"`,
    `$env:ALL_PROXY = "socks5h://127.0.0.1:${cfg.socksPort}"`,
    `Write-Host "Bypass Frankenstein active -> SOCKS5 :${cfg.socksPort} | HTTP :${cfg.httpProxyPort}"`,
    '',
  ].join('\n');

  const linuxLaunchSh = [
    '#!/usr/bin/env bash',
    'set -euo pipefail',
    `# Bypass Frankenstein Linux/Android Launcher for ${accountId}`,
    `# Active Layers: ${activeLayers.join(' + ')}`,
    cfg.enableByedpi ? `${byedpiCmd} &` : '# ByeDPI disabled',
    cfg.enableZapret ? `sudo ${zapretLinuxCmd} &` : '# Zapret nfqws disabled',
    cfg.enableAmneziaWg ? `sudo awg-quick up .omni/network/amneziawg.frankenstein.${accountId}.conf || true` : '# AmneziaWG disabled',
    cfg.enableSingbox ? `sing-box run -c .omni/network/sing-box.frankenstein.${accountId}.json &` : '# sing-box disabled',
    `export HTTP_PROXY="http://127.0.0.1:${cfg.httpProxyPort}" HTTPS_PROXY="http://127.0.0.1:${cfg.httpProxyPort}" ALL_PROXY="socks5h://127.0.0.1:${cfg.socksPort}"`,
    `echo "Bypass Frankenstein READY (SOCKS5 127.0.0.1:${cfg.socksPort}, HTTP 127.0.0.1:${cfg.httpProxyPort})"`,
    '',
  ].join('\n');

  const files = [
    { relPath: `.omni/network/sing-box.frankenstein.${accountId}.json`, format: 'sing-box Multi-Layer', content: JSON.stringify(singboxFrank, null, 2) },
    { relPath: `.omni/network/zapret-byedpi.${accountId}.conf`, format: 'Zapret + ByeDPI', content: `${zapretWinCmd}\n\n# Linux nfqws:\n${zapretLinuxCmd}\n\n# ByeDPI SOCKS5:\n${byedpiCmd}\n` },
    { relPath: `.omni/network/amneziawg.frankenstein.${accountId}.conf`, format: 'AmneziaWG AWG', content: awgConf },
    { relPath: `.omni/network/frankenstein-launch.${accountId}.ps1`, format: 'Windows PS1', content: winLaunchPs1 },
    { relPath: `.omni/network/frankenstein-launch.${accountId}.sh`, format: 'Linux/Termux SH', content: linuxLaunchSh },
  ];

  const privacyGateCheck = searxRoadshieldGateTs(privacyScope, 'code_verify', 'bypass-connectivity');
  const leakChecks = [
    {
      check: 'sticky_ip_determinism',
      passed: stickyRoute.stickyGuaranteed,
      detail: `FNV-1a ${stickyRoute.fnv1a32} -> ${chosenNode}`,
    },
    {
      check: 'dns_doh_anti_leak',
      passed: cfg.dohServer.startsWith('https://') && singboxFrank.dns.strategy === 'ipv4_only',
      detail: `DoH ${cfg.dohServer} + ipv4_only`,
    },
    {
      check: 'quic_webrtc_udp443_block',
      passed: cfg.blockQuicUdp443,
      detail: cfg.blockQuicUdp443 ? 'UDP:443 QUIC заблокирован против утечек WebRTC/HTTP3' : 'Внимание: UDP:443 не заблокирован',
    },
    {
      check: 'dpi_desync_layers',
      passed: activeLayers.length > 0 && cfg.fakeTtl >= 1 && cfg.fakeTtl <= 12,
      detail: `${activeLayers.join(' + ')} (TTL=${cfg.fakeTtl}, AWG Jc=${cfg.awgJc})`,
    },
    {
      check: 'airgap_privacy_gate',
      passed: privacyScope === 'STANDARD_CLOUD_ALLOWED' ? privacyGateCheck.egressAllowed === true : privacyGateCheck.egressAllowed === false,
      detail: `PrivacyGate (${privacyScope})`,
    },
  ];

  return {
    accountId,
    preset: cfg.preset,
    activeLayers,
    stickyIp: chosenNode,
    fnv1a32: stickyRoute.fnv1a32,
    files,
    leakChecks,
    privacyGateCheck,
  };
}

export async function probeLiveBypassConnectivity(
  targets: string[],
  dohServer: string,
  privacyScope: PrivacyScope,
): Promise<{
  privacyBlocked: boolean;
  dohOk: boolean;
  dohLatencyMs: number;
  dohAnswer?: string;
  targetProbes: Array<{ target: string; ok: boolean; status?: number; latencyMs: number; error?: string }>;
}> {
  if (privacyScope !== 'STANDARD_CLOUD_ALLOWED') {
    return {
      privacyBlocked: true,
      dohOk: false,
      dohLatencyMs: 0,
      targetProbes: targets.map((t) => ({
        target: t,
        ok: false,
        latencyMs: 0,
        error: `Заблокировано PrivacyGate (${privacyScope})`,
      })),
    };
  }

  let dohOk = false;
  let dohLatencyMs = 0;
  let dohAnswer = '';
  const dohStart = Date.now();
  try {
    const u = `${dohServer}?name=api.github.com&type=A`;
    const r = await fetch(u, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(4000) });
    dohLatencyMs = Date.now() - dohStart;
    dohOk = r.ok;
    if (r.ok) {
      const json = (await r.json()) as { Answer?: Array<{ data?: string }> };
      dohAnswer = json.Answer?.[0]?.data ?? 'OK';
    }
  } catch (err) {
    dohLatencyMs = Date.now() - dohStart;
    dohAnswer = (err as Error).message;
  }

  const targetProbes: Array<{ target: string; ok: boolean; status?: number; latencyMs: number; error?: string }> = [];
  for (const rawTarget of targets.slice(0, 6)) {
    const url = rawTarget.startsWith('http') ? rawTarget : `https://${rawTarget}`;
    const st = Date.now();
    try {
      const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(3800) });
      targetProbes.push({ target: rawTarget, ok: r.status < 500, status: r.status, latencyMs: Date.now() - st });
    } catch (err) {
      targetProbes.push({ target: rawTarget, ok: false, latencyMs: Date.now() - st, error: (err as Error).message });
    }
  }

  return {
    privacyBlocked: false,
    dohOk,
    dohLatencyMs,
    dohAnswer,
    targetProbes,
  };
}

// ============================================================================
// Account Switcher Frankenstein (cc-switch + VaultCore Unseal + Hot-Apply)
// ============================================================================

export function vaultUnsealCredential(
  sealed: VaultSealedCredential,
  profileId: string,
  masterSeed = 'omni-vaultcore-v8.1-local',
): string {
  const subkey = crypto.hkdfSync(
    'sha256',
    Buffer.from(masterSeed, 'utf8'),
    Buffer.from(profileId, 'utf8'),
    Buffer.from('cc-switch-vaultcore', 'utf8'),
    32,
  );
  const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(subkey), Buffer.from(sealed.ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(sealed.tagHex, 'hex'));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(sealed.ciphertextHex, 'hex')),
    decipher.final(),
  ]);
  return plaintext.toString('utf8');
}

export interface AccountHotSwapConfig {
  haikuModel?: string;
  sonnetModel?: string;
  opusModel?: string;
  primaryModel?: string;
  baseUrlOverride?: string;
}

export function compileAccountHotSwapFiles(
  account: SwitchPoolAccount & AccountHotSwapConfig,
  bypassPort = 10809,
): Array<{ coderId: string; relPath: string; content: string; purpose: string }> {
  const envProxy =
    account.roadShieldMode === 'Direct'
      ? {}
      : {
          HTTP_PROXY: `http://127.0.0.1:${bypassPort}`,
          HTTPS_PROXY: `http://127.0.0.1:${bypassPort}`,
        };

  const baseUrl = account.baseUrlOverride || (
    account.provider.includes('Claude')
      ? 'https://api.anthropic.com'
      : account.provider.includes('Codex') || account.provider.includes('OpenAI')
        ? 'https://api.openai.com/v1'
        : account.provider.includes('Antigravity')
          ? 'http://127.0.0.1:50999'
          : 'https://generativelanguage.googleapis.com/v1beta'
  );

  return [
    {
      coderId: 'claude_code',
      relPath: '.omni/directed/coders/claude_code/.claude/active-switch.json',
      content: JSON.stringify(
        {
          ccSwitchProfile: account.id,
          label: account.label,
          stickyIp: account.stickyIp,
          roadShieldMode: account.roadShieldMode,
          env: {
            ANTHROPIC_BASE_URL: baseUrl,
            ANTHROPIC_MODEL: account.primaryModel || account.sonnetModel || 'claude-sonnet-4-6',
            ANTHROPIC_DEFAULT_HAIKU_MODEL: account.haikuModel || 'claude-haiku-4-5',
            ANTHROPIC_DEFAULT_SONNET_MODEL: account.sonnetModel || 'claude-sonnet-4-6',
            ANTHROPIC_DEFAULT_OPUS_MODEL: account.opusModel || 'claude-opus-4-6',
            ...envProxy,
          },
        },
        null,
        2,
      ),
      purpose: 'Hot-swap профиль Claude Code (cc-switch parity + Sticky IP)',
    },
    {
      coderId: 'openai_codex',
      relPath: '.omni/directed/coders/openai_codex/.codex/active-switch.toml',
      content: [
        `# cc-switch active profile: ${account.label} (${account.stickyIp})`,
        `model = "${account.primaryModel || 'gpt-5.3-codex'}"`,
        `model_provider = "omni_active_switch"`,
        '',
        '[model_providers.omni_active_switch]',
        `name = "${account.provider} (${account.label})"`,
        `base_url = "${baseUrl}"`,
        `wire_api = "responses"`,
        '',
        '[shell_environment_policy]',
        `# RoadShield route: ${account.roadShieldMode}`,
        ...(account.roadShieldMode === 'Direct' ? [] : [`HTTPS_PROXY = "http://127.0.0.1:${bypassPort}"`]),
        '',
      ].join('\n'),
      purpose: 'Hot-swap профиль OpenAI Codex CLI',
    },
    {
      coderId: 'google_antigravity',
      relPath: '.omni/directed/coders/google_antigravity/.agent/active-switch.json',
      content: JSON.stringify(
        {
          accountId: account.id,
          label: account.label,
          roadShieldMode: account.roadShieldMode,
          stickyIp: account.stickyIp,
          cloudCodeUrl: account.provider.includes('Antigravity') ? baseUrl : 'http://127.0.0.1:50999',
          activeModel: account.primaryModel || 'omni-claude-sonnet-4.6',
        },
        null,
        2,
      ),
      purpose: 'Hot-swap профиль Google Antigravity IDE',
    },
    {
      coderId: 'opencode',
      relPath: '.omni/directed/coders/opencode/active-switch.json',
      content: JSON.stringify(
        {
          activeAccount: account.id,
          provider: account.provider,
          baseUrl,
          model: account.primaryModel || 'claude-sonnet-4-6',
          small_model: account.haikuModel || 'claude-haiku-4-5',
          stickyIp: account.stickyIp,
        },
        null,
        2,
      ),
      purpose: 'Hot-swap профиль OpenCode',
    },
  ];
}

// ============================================================================
// Bidirectional Discovery & Import FROM Existing Project & Coders
// ============================================================================

export interface DiscoveredAssetItem {
  id: string;
  kind: 'skill' | 'mcp' | 'command' | 'model';
  sourceType: 'project' | 'coder';
  sourceLabel: string;
  sourcePath: string;
  name: string;
  description: string;
  payload: Record<string, unknown>;
  alreadyRegistered: boolean;
}

export function discoverProjectAndCoderAssets(
  workspaceRoot: string,
  scanSubdir: string,
  existingSkillIds: Set<string>,
  existingMcpIds: Set<string>,
  existingModelIds: Set<string>,
): {
  scannedRoot: string;
  scannedSources: string[];
  assets: DiscoveredAssetItem[];
} {
  const cleanSub = (scanSubdir || '').trim().replace(/\.\./g, '');
  const resolvedRoot = cleanSub && cleanSub !== '.'
    ? path.resolve(workspaceRoot, cleanSub)
    : workspaceRoot;
  const safeRoot = resolvedRoot.startsWith(workspaceRoot) && fs.existsSync(resolvedRoot)
    ? resolvedRoot
    : workspaceRoot;

  const assets: DiscoveredAssetItem[] = [];
  const scannedSources: string[] = [];

  const scanSkillFolders = (relFolder: string, sourceType: 'project' | 'coder', sourceLabel: string) => {
    const absFolder = path.join(safeRoot, relFolder);
    if (!fs.existsSync(absFolder) || !fs.statSync(absFolder).isDirectory()) return;
    scannedSources.push(relFolder);
    for (const entry of fs.readdirSync(absFolder, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const mdPath = path.join(absFolder, entry.name, 'SKILL.md');
        if (fs.existsSync(mdPath)) {
          const content = fs.readFileSync(mdPath, 'utf8');
          const nameMatch = /^name:\s*([^\r\n]+)/m.exec(content);
          const descMatch = /^description:\s*"?([^"\r\n]+)"?/m.exec(content);
          const compactMatch = /##\s*Компактная[^\n]*\n([^\n]+)/.exec(content);
          const skillId = (nameMatch?.[1] || entry.name).trim().toLowerCase().replace(/[^a-z0-9-]/g, '-');
          assets.push({
            id: `disc-skill-${sourceLabel}-${skillId}`,
            kind: 'skill',
            sourceType,
            sourceLabel,
            sourcePath: path.relative(workspaceRoot, mdPath),
            name: skillId,
            description: descMatch?.[1]?.trim() || content.split('\n').find((l) => l.startsWith('# '))?.slice(2) || skillId,
            payload: {
              id: skillId,
              title: descMatch?.[1]?.trim() || skillId,
              compactBody: compactMatch?.[1]?.trim() || content.slice(0, 420),
              fullBody: content.slice(0, 3200),
              sourcePath: path.relative(workspaceRoot, mdPath),
            },
            alreadyRegistered: existingSkillIds.has(skillId),
          });
        }
      } else if (entry.name.endsWith('.mdc') || entry.name.endsWith('.md')) {
        const full = path.join(absFolder, entry.name);
        const content = fs.readFileSync(full, 'utf8');
        const slug = entry.name.replace(/\.(mdc|md)$/i, '').toLowerCase().replace(/[^a-z0-9-]/g, '-');
        const isCmd = relFolder.includes('commands') || relFolder.includes('workflows');
        assets.push({
          id: `disc-${isCmd ? 'cmd' : 'skill'}-${sourceLabel}-${slug}`,
          kind: isCmd ? 'command' : 'skill',
          sourceType,
          sourceLabel,
          sourcePath: path.relative(workspaceRoot, full),
          name: isCmd ? `/${slug}` : slug,
          description: content.split('\n').find((l) => l.trim() && !l.startsWith('---'))?.slice(0, 140) || entry.name,
          payload: isCmd
            ? { trigger: `/${slug}`, title: slug, prompt: content.slice(0, 1200) }
            : { id: slug, title: `${sourceLabel}: ${slug}`, compactBody: content.slice(0, 400), fullBody: content.slice(0, 2500) },
          alreadyRegistered: isCmd ? false : existingSkillIds.has(slug),
        });
      }
    }
  };

  // Scan project & coder skill/rule/workflow locations
  scanSkillFolders('skills', 'project', 'Проект: skills/');
  scanSkillFolders('.claude/skills', 'coder', 'Claude Code');
  scanSkillFolders('.claude/commands', 'coder', 'Claude Code Commands');
  scanSkillFolders('.codex/skills', 'coder', 'OpenAI Codex');
  scanSkillFolders('.gemini/skills', 'coder', 'Gemini CLI');
  scanSkillFolders('.opencode/skills', 'coder', 'OpenCode');
  scanSkillFolders('.agent/skills', 'coder', 'Google Antigravity');
  scanSkillFolders('.agent/workflows', 'coder', 'Antigravity Workflows');
  scanSkillFolders('.agents/skills', 'coder', 'Universal .agents');
  scanSkillFolders('.cursor/rules', 'coder', 'Cursor MDC');

  // Scan existing MCP & Model JSON/TOML configs
  const mcpConfigCandidates: Array<{ rel: string; sourceType: 'project' | 'coder'; label: string }> = [
    { rel: '.mcp.json', sourceType: 'project', label: 'Проект .mcp.json' },
    { rel: 'mcp_config.json', sourceType: 'coder', label: 'Antigravity mcp_config.json' },
    { rel: '.gemini/settings.json', sourceType: 'coder', label: 'Gemini CLI settings' },
    { rel: 'opencode.json', sourceType: 'coder', label: 'OpenCode config' },
    { rel: '.cursor/mcp.json', sourceType: 'coder', label: 'Cursor MCP' },
    { rel: '.omni/directed/projects/omni-workspace/.mcp.json', sourceType: 'project', label: 'Directed Project MCP' },
    { rel: '.omni/directed/coders/claude_code/.mcp.json', sourceType: 'coder', label: 'Directed Claude MCP' },
    { rel: '.omni/directed/coders/google_antigravity/mcp_config.json', sourceType: 'coder', label: 'Directed Antigravity MCP' },
  ];

  for (const cand of mcpConfigCandidates) {
    const abs = path.join(safeRoot, cand.rel);
    if (!fs.existsSync(abs)) continue;
    scannedSources.push(cand.rel);
    try {
      const json = JSON.parse(fs.readFileSync(abs, 'utf8')) as Record<string, unknown>;
      const serversObj = (json.mcpServers || json.mcp) as Record<string, Record<string, unknown>> | undefined;
      if (serversObj && typeof serversObj === 'object') {
        for (const [srvId, srvBody] of Object.entries(serversObj)) {
          assets.push({
            id: `disc-mcp-${cand.label}-${srvId}`,
            kind: 'mcp',
            sourceType: cand.sourceType,
            sourceLabel: cand.label,
            sourcePath: cand.rel,
            name: srvId,
            description: `Команда: ${Array.isArray(srvBody.command) ? srvBody.command.join(' ') : String(srvBody.command ?? 'custom')}`,
            payload: { serverId: srvId, config: srvBody },
            alreadyRegistered: existingMcpIds.has(srvId),
          });
        }
      }
      if (json.provider && typeof json.provider === 'object') {
        for (const [provKey, provVal] of Object.entries(json.provider as Record<string, { models?: Record<string, unknown> }>)) {
          for (const mdlId of Object.keys(provVal?.models ?? {})) {
            assets.push({
              id: `disc-model-${cand.label}-${mdlId}`,
              kind: 'model',
              sourceType: cand.sourceType,
              sourceLabel: cand.label,
              sourcePath: cand.rel,
              name: mdlId,
              description: `Модель из ${cand.label} (провайдер ${provKey})`,
              payload: { modelId: mdlId, providerHint: provKey },
              alreadyRegistered: existingModelIds.has(mdlId),
            });
          }
        }
      }
    } catch {
      // ignore invalid config JSON
    }
  }

  // Scan Codex TOML for MCP & models
  for (const tomlRel of ['.codex/config.toml', '.omni/directed/coders/openai_codex/.codex/config.toml']) {
    const abs = path.join(safeRoot, tomlRel);
    if (!fs.existsSync(abs)) continue;
    scannedSources.push(tomlRel);
    const raw = fs.readFileSync(abs, 'utf8');
    const mcpMatches = raw.matchAll(/\[mcp_servers\.([a-zA-Z0-9_-]+)\]/g);
    for (const m of mcpMatches) {
      assets.push({
        id: `disc-mcp-codex-${m[1]}`,
        kind: 'mcp',
        sourceType: 'coder',
        sourceLabel: 'OpenAI Codex TOML',
        sourcePath: tomlRel,
        name: m[1],
        description: 'Обнаружен в [mcp_servers.*] секции config.toml',
        payload: { serverId: m[1], sourceToml: tomlRel },
        alreadyRegistered: existingMcpIds.has(m[1]),
      });
    }
  }

  // Scan package.json scripts as runnable project slash commands & Cargo.toml workspace crates
  const pkgPath = path.join(safeRoot, 'package.json');
  if (fs.existsSync(pkgPath)) {
    scannedSources.push('package.json');
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { name?: string; scripts?: Record<string, string> };
      for (const [scriptName, cmd] of Object.entries(pkg.scripts ?? {})) {
        assets.push({
          id: `disc-cmd-npm-${scriptName}`,
          kind: 'command',
          sourceType: 'project',
          sourceLabel: `package.json (${pkg.name ?? 'app'})`,
          sourcePath: 'package.json',
          name: `/${scriptName}`,
          description: `npm run ${scriptName}: ${cmd}`,
          payload: { trigger: `/${scriptName}`, title: `Запуск npm script: ${scriptName}`, prompt: `Выполнить и проверить скрипт проекта \`npm run ${scriptName}\` (${cmd})` },
          alreadyRegistered: false,
        });
      }
    } catch {
      // ignore
    }
  }

  const cargoPath = path.join(safeRoot, 'Cargo.toml');
  if (fs.existsSync(cargoPath)) {
    scannedSources.push('Cargo.toml');
    const cargoRaw = fs.readFileSync(cargoPath, 'utf8');
    const memberMatches = cargoRaw.matchAll(/"(crates\/[^"]+)"/g);
    for (const m of memberMatches) {
      const crateName = m[1].split('/').pop() || m[1];
      assets.push({
        id: `disc-cmd-cargo-${crateName}`,
        kind: 'command',
        sourceType: 'project',
        sourceLabel: 'Cargo Workspace',
        sourcePath: 'Cargo.toml',
        name: `/check-${crateName}`,
        description: `Cargo check & test для крейта ${m[1]}`,
        payload: { trigger: `/check-${crateName}`, title: `Проверка ${crateName}`, prompt: `Проверить Rust-крейт ${m[1]} на ошибки, clippy и zeroize` },
        alreadyRegistered: false,
      });
    }
  }

  return {
    scannedRoot: path.relative(workspaceRoot, safeRoot) || '.',
    scannedSources: Array.from(new Set(scannedSources)),
    assets,
  };
}

// ============================================================================
// Rich Fleet Projects, Slash Commands & Informative Task Execution
// ============================================================================

export interface OmniProjectRecord {
  id: string;
  name: string;
  rootRel: string;
  stack: string;
  defaultCoder: string;
  defaultModel: string;
  gitBranch: string;
  description: string;
}

export interface SlashCommandDef {
  command: string;
  title: string;
  category: 'Audit' | 'Build' | 'Sync' | 'Bypass' | 'Distill' | 'Custom';
  description: string;
  recommendedCoder: string;
  recommendedTopology: 'Pipeline' | 'Parallel Worktree' | 'Competitive Best-of-N' | 'Red-Team';
  promptTemplate: string;
}

export const DEFAULT_PROJECTS: OmniProjectRecord[] = [
  {
    id: 'proj-omniagents-core',
    name: 'OmniAgents OS Monorepo',
    rootRel: '.',
    stack: 'Rust (9 crates) + TypeScript/React + uv Python + Flutter',
    defaultCoder: 'omnicoder',
    defaultModel: 'claude-sonnet-4-6',
    gitBranch: 'main',
    description: 'Основной монорепозиторий ОС: ядро Rust, OmniFrankenstein, панель управления и мобильный APK',
  },
  {
    id: 'proj-rust-crates',
    name: 'Contour 1: Pure Rust Crates',
    rootRel: 'crates',
    stack: 'Rust + Cargo + BLAKE3 + zeroize + SQLCipher',
    defaultCoder: 'claude_code',
    defaultModel: 'claude-opus-4-6',
    gitBranch: 'wt/contour1-rust',
    description: 'Изолированный контур ядра Rust (sandbox, memory, distiller, frankenstein)',
  },
  {
    id: 'proj-distill-sidecar',
    name: 'Contour 2: OmniDistill uv Sidecar',
    rootRel: 'sidecar/omni-distill-trainer',
    stack: 'Python 3.12 + uv + QLoRA + Zstd + Parquet',
    defaultCoder: 'openai_codex',
    defaultModel: 'gpt-5.3-codex',
    gitBranch: 'wt/distill-vram-cap',
    description: 'Изолированный трейнер локальных адаптеров LoRA под RTX 3060 (потолок 5.2 ГБ VRAM)',
  },
  {
    id: 'proj-mobile-apk',
    name: 'OmniAgents Android APK (Flutter)',
    rootRel: 'mobile/omni_agents_mobile',
    stack: 'Flutter 3.x + Dart + flutter_rust_bridge v2 + iroh QUIC',
    defaultCoder: 'google_antigravity',
    defaultModel: 'gemini-2.5-pro',
    gitBranch: 'wt/mobile-apk-frb2',
    description: 'Мобильный компаньон LAN/P2P для HITL-аппрувов, терминала PTY и пульта слайдов',
  },
];

export const DEFAULT_SLASH_COMMANDS: SlashCommandDef[] = [
  {
    command: '/fix-rust',
    title: 'Диагностика и фикс Rust-ошибок',
    category: 'Build',
    description: 'RTK-кластеризация cargo ошибок + AST skeleton чтение без .unwrap()',
    recommendedCoder: 'omnicoder',
    recommendedTopology: 'Pipeline',
    promptTemplate: '/fix-rust Проанализируй crates/ на ошибки компиляции и unsafe .unwrap() без паник',
  },
  {
    command: '/audit-sec',
    title: 'Red-Team аудит PrivacyGate & Secrets',
    category: 'Audit',
    description: 'Запуск dcg-guard + cc-switch-redact + zeroize/SQLCipher аудит проекта',
    recommendedCoder: 'claude_code',
    recommendedTopology: 'Red-Team',
    promptTemplate: '/audit-sec Провести Red-Team аудит секретов, PrivacyGate и опасных команд',
  },
  {
    command: '/antigravity-model',
    title: 'Настроить прокси моделей Antigravity',
    category: 'Sync',
    description: 'Запуск CLOUD_CODE_URL=http://127.0.0.1:50999 + генерация каталога моделей',
    recommendedCoder: 'google_antigravity',
    recommendedTopology: 'Pipeline',
    promptTemplate: '/antigravity-model Проверить каталог моделей CLOUD_CODE_URL и синхронизировать с OpenAI/Ollama',
  },
  {
    command: '/bypass-route',
    title: 'Сборка и аудит сетевого байпаса',
    category: 'Bypass',
    description: 'sing-box + Zapret + ByeDPI + AmneziaWG + тест DoH и QUIC UDP:443',
    recommendedCoder: 'omnicoder',
    recommendedTopology: 'Pipeline',
    promptTemplate: '/bypass-route Собрать мультислойный профиль RoadShield и проверить утечки DNS/WebRTC',
  },
  {
    command: '/sync-coders',
    title: 'Прямое направление навыков во все кодеры',
    category: 'Sync',
    description: 'Компиляция AGENTS.core.md + SKILL.md + MCP + модели в нативные конфиги 9 кодеров',
    recommendedCoder: 'opencode',
    recommendedTopology: 'Parallel Worktree',
    promptTemplate: '/sync-coders Направить активные навыки, MCP и модели во все кодеры с проверкой приёмки 6/6',
  },
  {
    command: '/distill-trace',
    title: 'Дистилляция трассы SFT/ORPO в LoRA',
    category: 'Distill',
    description: 'Захват трассы Tier 2 -> .omnidistill.zst -> QLoRA <=5.2 ГБ -> Shadow Exam',
    recommendedCoder: 'openai_codex',
    recommendedTopology: 'Pipeline',
    promptTemplate: '/distill-trace Перекомпилировать золотые трассы и прогнать Shadow Exam для нового адаптера',
  },
  {
    command: '/repro-bug',
    title: 'Repro-First поиск и фикс регрессии',
    category: 'Build',
    description: 'Test-Impact анализ за 2 с + git bisect по истории + минимальный патч',
    recommendedCoder: 'claude_code',
    recommendedTopology: 'Competitive Best-of-N',
    promptTemplate: '/repro-bug Воспроизвести падающий тест до исправления и локализовать регрессию',
  },
  {
    command: '/release-check',
    title: 'Предрелизная проверка Release Factory',
    category: 'Audit',
    description: 'OmniQA Lab + Patch-Overlay аудит + BLAKE3/SHA256 контрольные суммы',
    recommendedCoder: 'omnicoder',
    recommendedTopology: 'Red-Team',
    promptTemplate: '/release-check Проверить готовность артефактов Windows x64 / .omnimod / Android APK к релизу',
  },
  {
    command: '/slides-verbatim',
    title: 'Слайды Verbatim 100% без обрезаний',
    category: 'Distill',
    description: 'Генерация OOXML .pptx + Typst + WCAG AAA Scrim',
    recommendedCoder: 'google_ai_studio',
    recommendedTopology: 'Pipeline',
    promptTemplate: '/slides-verbatim Сформировать презентацию с 100% сохранностью текста и проверкой WCAG AAA',
  },
  {
    command: '/med-verify',
    title: 'Анти-галлюцинаторная проверка DOI/PMID',
    category: 'Audit',
    description: 'Грейдинг 1A-4 через Crossref, PubMed, OpenAlex + блокировка ретракций',
    recommendedCoder: 'gemini_cli',
    recommendedTopology: 'Pipeline',
    promptTemplate: '/med-verify Проверить научные ссылки DOI/PMID по открытым базам без галлюцинаций',
  },
];

export interface WorkerExecutionReport {
  projectId: string;
  projectName: string;
  projectRoot: string;
  slashCommand: string | null;
  modelId: string;
  providerId: string;
  routedSkills: string[];
  activatedMcps: string[];
  inspectedFiles: string[];
  privacyVerdict: string;
  tokensSavedEst: number;
  summaryText: string;
  timeline: Array<{ phase: string; detail: string; at: string; status: 'done' | 'active' }>;
  matchedFiles?: string[];
  secretFindingsCount?: number;
  toolOutputs?: Array<{ tool: string; exitCode: number; durationMs: number; output: string }>;
  executedAt?: string;
}

export function inspectProjectDirectorySummary(workspaceRoot: string, projectRootRel: string): {
  exists: boolean;
  fileCount: number;
  sampleFiles: string[];
  detectedStack: string[];
} {
  const cleanRel = (projectRootRel || '.').replace(/\.\./g, '');
  const abs = cleanRel === '.' ? workspaceRoot : path.resolve(workspaceRoot, cleanRel);
  if (!abs.startsWith(workspaceRoot) || !fs.existsSync(abs)) {
    return { exists: false, fileCount: 0, sampleFiles: [], detectedStack: [] };
  }
  const sampleFiles: string[] = [];
  const stack = new Set<string>();
  const skip = new Set(['node_modules', 'target', '.git', 'dist', '.playwright-cli']);
  let count = 0;

  const walk = (dir: string, depth: number) => {
    if (depth > 2 || count > 180) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (skip.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else {
        count += 1;
        if (entry.name.endsWith('.rs') || entry.name === 'Cargo.toml') stack.add('Rust');
        if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx') || entry.name === 'package.json') stack.add('TypeScript/React');
        if (entry.name.endsWith('.py') || entry.name === 'pyproject.toml') stack.add('Python/uv');
        if (entry.name.endsWith('.dart') || entry.name === 'pubspec.yaml') stack.add('Flutter/Dart');
        if (sampleFiles.length < 10) {
          sampleFiles.push(path.relative(workspaceRoot, full));
        }
      }
    }
  };
  walk(abs, 0);
  return {
    exists: true,
    fileCount: count,
    sampleFiles,
    detectedStack: Array.from(stack),
  };
}

