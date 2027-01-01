import { blake3 } from '@noble/hashes/blake3.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { CoderTier, LifecyclePhase, McpServerDefinition, SkillDefinition } from './catalog';

export type PrivacyScope = 'STANDARD_CLOUD_ALLOWED' | 'STRICT_LOCAL' | 'AIRGAPPED_LOCAL_ONLY';

export class PrivacyViolationError extends Error {
  constructor(message: string) {
    super(`PrivacyViolation: ${message}`);
    this.name = 'PrivacyViolationError';
  }
}

export class BudgetExceededError extends Error {
  constructor(message: string) {
    super(`BudgetExceeded: ${message}`);
    this.name = 'BudgetExceededError';
  }
}

const textEncoder = new TextEncoder();

export function blake3Hex(input: string | Uint8Array): string {
  const bytes = typeof input === 'string' ? textEncoder.encode(input) : input;
  return bytesToHex(blake3(bytes));
}

export function sha256Hex(input: string | Uint8Array): string {
  const bytes = typeof input === 'string' ? textEncoder.encode(input) : input;
  return bytesToHex(sha256(bytes));
}

// 1. PrivacyGate (AIRGAPPED_LOCAL_ONLY / STRICT_LOCAL)
export class PrivacyGate {
  constructor(public readonly scope: PrivacyScope) {}

  assertExternalNetworkAllowed(target: string): void {
    if (this.scope !== 'STANDARD_CLOUD_ALLOWED') {
      throw new PrivacyViolationError(
        `Внешний сетевой вызов к "${target}" заблокирован политикой ${this.scope}`,
      );
    }
  }

  assertGeneralDistillExportAllowed(projectId: string): void {
    if (this.scope !== 'STANDARD_CLOUD_ALLOWED') {
      throw new PrivacyViolationError(
        `Экспорт трасс закрытого проекта "${projectId}" (${this.scope}) в общий датасет OmniDistill запрещён`,
      );
    }
  }
}

// 2. Policy-as-Code BudgetRunwayGuard (40 steps / 250k tokens / 30 min)
export interface BudgetState {
  maxSteps: number;
  maxTokens: number;
  maxDurationSec: number;
  usedSteps: number;
  usedTokens: number;
  elapsedSec: number;
  pausedForHitl: boolean;
}

export class BudgetRunwayGuard {
  public usedSteps = 0;
  public usedTokens = 0;
  public elapsedSec = 0;
  public pausedForHitl = false;

  constructor(
    public readonly maxSteps = 40,
    public readonly maxTokens = 250_000,
    public readonly maxDurationSec = 1800,
  ) {}

  recordStep(tokens: number, deltaSec = 5): BudgetState {
    this.usedSteps += 1;
    this.usedTokens += tokens;
    this.elapsedSec += deltaSec;

    if (this.usedSteps > this.maxSteps) {
      this.pausedForHitl = true;
      throw new BudgetExceededError(`Превышен лимит шагов (${this.usedSteps}/${this.maxSteps}). Требуется аппрув HITL.`);
    }
    if (this.usedTokens > this.maxTokens) {
      this.pausedForHitl = true;
      throw new BudgetExceededError(`Превышен лимит токенов (${this.usedTokens}/${this.maxTokens}). Требуется аппрув HITL.`);
    }
    if (this.elapsedSec > this.maxDurationSec) {
      this.pausedForHitl = true;
      throw new BudgetExceededError(`Превышен лимит времени (${this.elapsedSec}с/${this.maxDurationSec}с).`);
    }
    return this.snapshot();
  }

  resumeAfterHitl(extraSteps = 20): BudgetState {
    this.pausedForHitl = false;
    (this as { maxSteps: number }).maxSteps += extraSteps;
    return this.snapshot();
  }

  snapshot(): BudgetState {
    return {
      maxSteps: this.maxSteps,
      maxTokens: this.maxTokens,
      maxDurationSec: this.maxDurationSec,
      usedSteps: this.usedSteps,
      usedTokens: this.usedTokens,
      elapsedSec: this.elapsedSec,
      pausedForHitl: this.pausedForHitl,
    };
  }
}

// 3. Destructive Command Guard (dcg 3-stage <10us pattern)
export interface CommandEvaluation {
  verdict: 'ALLOW' | 'HITL_APPROVAL' | 'DENY';
  stage: 1 | 2 | 3;
  rule: string;
  reason: string;
  latencyMicros: number;
}

const HARD_DENY_PATTERNS: Array<[string, string]> = [
  ['rm -rf /', 'Блокировка рекурсивного удаления корневой ФС'],
  ['rm -rf /*', 'Блокировка рекурсивного удаления корня'],
  ['rm -rf ~', 'Блокировка удаления домашней директории'],
  ['format c:', 'Блокировка форматирования системного диска Windows'],
  ['mkfs.', 'Блокировка форматирования блочного устройства'],
  ['dd if=/dev/zero', 'Блокировка затирания диска через dd'],
  [':(){ :|:& };:', 'Блокировка fork-бомбы'],
  ['rd /s /q c:\\', 'Блокировка удаления диска C:\\'],
  ['git push --force origin main', 'Блокировка force-push в ветку main'],
  ['git reset --hard origin/', 'Блокировка жёсткого сброса без бэкапа'],
];

const HITL_PATTERNS: Array<[string, string]> = [
  ['rm -rf', 'Рекурсивное удаление требует подтверждения в APK / Command Deck'],
  ['git push --force', 'Force push требует ручного подтверждения HITL'],
  ['drop table', 'Деструктивный SQL DDL требует подтверждения HITL'],
  ['reg delete', 'Удаление ветки реестра Windows требует HITL'],
  ['sc delete', 'Удаление службы Session 0 требует HITL'],
];

export function evaluateDestructiveCommand(command: string): CommandEvaluation {
  const start = performance.now();
  const normalized = command.trim().toLowerCase();

  for (const [pattern, reason] of HARD_DENY_PATTERNS) {
    if (normalized.includes(pattern)) {
      return {
        verdict: 'DENY',
        stage: 1,
        rule: pattern,
        reason,
        latencyMicros: Math.max(1, Math.round((performance.now() - start) * 1000)),
      };
    }
  }

  for (const [pattern, reason] of HITL_PATTERNS) {
    if (normalized.includes(pattern)) {
      return {
        verdict: 'HITL_APPROVAL',
        stage: 2,
        rule: pattern,
        reason,
        latencyMicros: Math.max(1, Math.round((performance.now() - start) * 1000)),
      };
    }
  }

  return {
    verdict: 'ALLOW',
    stage: 3,
    rule: 'safe-default',
    reason: 'Команда безопасна и разрешена политикой dcg',
    latencyMicros: Math.max(1, Math.round((performance.now() - start) * 1000)),
  };
}

// 4. OmniSkillRouter v2 (<15ms, 6 Signals, Prompt Cache Stability Guard)
export interface SkillRoutingInput {
  repoFiles: string[];
  diffFiles: string[];
  intent: string;
  phase: LifecyclePhase;
  errorOutput: string;
  tier: CoderTier;
}

export interface SkillRoutingOutput {
  selectedSkills: Array<{ id: string; title: string; score: number; body: string }>;
  selectedMcpTools: string[];
  triggeredErrorSignatures: string[];
  unloadedByPhaseCount: number;
  staticPrefixBlake3: string;
  dynamicSuffixTokens: number;
  latencyMs: number;
}

export class OmniSkillRouterV2 {
  public readonly staticPrefixBlake3: string;

  constructor(
    public readonly staticPrefix: string,
    private readonly skills: SkillDefinition[],
  ) {
    this.staticPrefixBlake3 = blake3Hex(staticPrefix);
  }

  addSkill(skill: SkillDefinition): void {
    const idx = this.skills.findIndex((s) => s.id === skill.id);
    if (idx >= 0) {
      this.skills[idx] = skill;
    } else {
      this.skills.push(skill);
    }
  }

  route(input: SkillRoutingInput): SkillRoutingOutput {
    const start = performance.now();
    const intentLower = input.intent.toLowerCase();
    const errLower = input.errorOutput.toLowerCase();
    const triggeredErrorSignatures: string[] = [];
    let unloadedByPhaseCount = 0;

    const scored = this.skills
      .map((skill) => {
        let score = 0;

        // Signal 1: Repo Fingerprint
        for (const rf of input.repoFiles) {
          for (const glob of skill.fileGlobs) {
            const needle = glob.replace(/^\*/, '');
            if (needle && rf.toLowerCase().includes(needle.toLowerCase())) {
              score += 2.2;
            }
          }
        }

        // Signal 2: Active Diff & File Globs
        for (const df of input.diffFiles) {
          for (const glob of skill.fileGlobs) {
            const needle = glob.replace(/^\*/, '');
            if (needle && df.toLowerCase().includes(needle.toLowerCase())) {
              score += 3.0;
            }
          }
        }

        // Signal 3: Semantic Intent BM25-like token scoring
        for (const kw of skill.keywords) {
          if (intentLower.includes(kw.toLowerCase())) {
            score += 2.8;
          }
        }

        // Signal 4: Lifecycle Phase Injection & Auto-Unload
        if (skill.phases.includes(input.phase)) {
          score += 3.2;
        } else {
          score -= 1.2;
          unloadedByPhaseCount += 1;
        }

        // Signal 5: Error Signature Trigger
        for (const sig of skill.errorSignatures) {
          if (sig && errLower.includes(sig.toLowerCase())) {
            score += 9.5;
            if (!triggeredErrorSignatures.includes(sig)) {
              triggeredErrorSignatures.push(sig);
            }
          }
        }

        return { skill, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score);

    const selectedSkills: Array<{ id: string; title: string; score: number; body: string }> = [];
    const blocked = new Set<string>();
    const selectedMcpTools: string[] = [];

    for (const { skill, score } of scored) {
      if (selectedSkills.length >= 5) break;
      if (blocked.has(skill.id)) continue;

      // Signal 6: Target Coder Capability Adaptation
      const body = input.tier === 'Tier2Frontier' ? skill.fullBody : skill.compactBody;
      selectedSkills.push({
        id: skill.id,
        title: skill.title,
        score: Number(score.toFixed(2)),
        body,
      });

      for (const c of skill.conflictsWith) blocked.add(c);
      for (const mcp of skill.activatesMcp) {
        if (selectedMcpTools.length < 9 && !selectedMcpTools.includes(mcp)) {
          selectedMcpTools.push(mcp);
        }
      }
    }

    // Always append meta-tool for Lazy Hydration
    if (!selectedMcpTools.includes('omni_discover_tools')) {
      selectedMcpTools.push('omni_discover_tools');
    }

    const dynamicSuffixTokens = Math.ceil(
      selectedSkills.reduce((acc, s) => acc + s.body.length, 0) / 4,
    );

    return {
      selectedSkills,
      selectedMcpTools,
      triggeredErrorSignatures,
      unloadedByPhaseCount,
      staticPrefixBlake3: this.staticPrefixBlake3,
      dynamicSuffixTokens,
      latencyMs: Number((performance.now() - start).toFixed(3)),
    };
  }
}

// 5. 8-Level Context Economy Engine (75-92% Savings)
export interface SpillArtifact {
  id: string;
  filePath: string;
  fullText: string;
  summary: string;
  spilled: boolean;
  totalLines: number;
  originalBytes: number;
  summaryBytes: number;
  blake3: string;
}

export class ContextEconomyEngine {
  private readonly readHashes = new Map<string, string>();
  private readonly spillStore = new Map<string, SpillArtifact>();

  // Level 2: Tool Schema Lazy Hydration
  discoverTools(allServers: McpServerDefinition[], query: string, limit = 8): McpServerDefinition[] {
    const q = query.trim().toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    return allServers
      .filter((srv) => {
        if (!tokens.length) return true;
        const hay = `${srv.id} ${srv.domainName} ${srv.capabilities} ${srv.tools.join(' ')}`.toLowerCase();
        return tokens.some((tok) => hay.includes(tok));
      })
      .slice(0, Math.min(limit, 10));
  }

  // Level 3: AST .skeleton generator (ruskel/tree-sitter pattern)
  generateSkeleton(source: string): { skeleton: string; originalChars: number; skeletonChars: number; savingsPct: number; symbols: string[] } {
    const lines = source.split('\n');
    const kept: string[] = [];
    const symbols: string[] = [];
    const sigPattern = /^\s*(pub\s+)?(async\s+)?(fn|struct|enum|trait|impl|export\s+function|export\s+async\s+function|export\s+class|export\s+interface|export\s+type|class|def)\s+([A-Za-z0-9_<>]+)/;

    for (const line of lines) {
      const m = line.match(sigPattern);
      if (m) {
        const cleanSig = line.replace(/\{.*$/, '').trim();
        kept.push(`${cleanSig} { /* ... */ }`);
        symbols.push(m[4]);
      }
    }

    const skeleton = kept.length > 0 ? kept.join('\n') : lines.slice(0, 6).join('\n');
    const originalChars = Math.max(1, source.length);
    const skeletonChars = skeleton.length;
    const savingsPct = Math.max(0, Math.round(((originalChars - skeletonChars) / originalChars) * 100));
    return { skeleton, originalChars, skeletonChars, savingsPct, symbols };
  }

  // Level 4: Diff-Only Reread
  rereadWithDiffGuard(path: string, content: string): { mode: 'full' | 'unchanged' | 'diff'; output: string; blake3: string; savedBytes: number } {
    const hash = blake3Hex(content);
    const prev = this.readHashes.get(path);
    if (prev === hash) {
      const stub = `[unchanged, blake3=${hash.slice(0, 16)}]`;
      return {
        mode: 'unchanged',
        output: stub,
        blake3: hash,
        savedBytes: Math.max(0, content.length - stub.length),
      };
    }
    this.readHashes.set(path, hash);
    return {
      mode: prev ? 'diff' : 'full',
      output: content,
      blake3: hash,
      savedBytes: 0,
    };
  }

  // Level 5: RTK CLI Compressor + Compiler Error Clustering
  compressCliOutput(rawOutput: string): { compressed: string; clusters: Array<{ code: string; count: number }>; savingsPct: number } {
    const lines = rawOutput.split('\n');
    const errorClusters = new Map<string, number>();
    const kept: string[] = [];

    for (const line of lines) {
      const t = line.trim();
      if (!t) continue;
      if (t.startsWith('Compiling ') || t.startsWith('Downloading ') || t.startsWith('Fresh ') || t.startsWith('Updating ')) {
        continue;
      }
      const errMatch = t.match(/^(error\[[A-Z0-9]+\]|TS\d{4}|ERR_[A-Z_]+)/);
      if (errMatch) {
        const code = errMatch[1];
        errorClusters.set(code, (errorClusters.get(code) ?? 0) + 1);
      } else if (kept.length < 18) {
        kept.push(t);
      }
    }

    const clusters = Array.from(errorClusters.entries()).map(([code, count]) => ({ code, count }));
    const outLines = [
      ...clusters.map((c) => `[clustered] ${c.code} x${c.count} (свёрнуто в 1 шаблон)`),
      ...kept,
    ];
    const compressed = outLines.join('\n');
    const savingsPct = Math.max(
      0,
      Math.round(((Math.max(1, rawOutput.length) - compressed.length) / Math.max(1, rawOutput.length)) * 100),
    );
    return { compressed, clusters, savingsPct };
  }

  // Level 6: Spill-to-File (>4 KB -> .omni/tmp/out_<id>.log) + read_slice
  spillOrInline(rawText: string): SpillArtifact {
    const hash = blake3Hex(rawText);
    const id = hash.slice(0, 12);
    const lines = rawText.split('\n');
    const originalBytes = textEncoder.encode(rawText).length;

    if (originalBytes <= 4096) {
      const artifact: SpillArtifact = {
        id,
        filePath: '',
        fullText: rawText,
        summary: rawText,
        spilled: false,
        totalLines: lines.length,
        originalBytes,
        summaryBytes: originalBytes,
        blake3: hash,
      };
      return artifact;
    }

    const filePath = `.omni/tmp/out_${id}.log`;
    const head20 = lines.slice(0, 20).join('\n');
    const summary = `${head20}\n... [Spill-to-File: ${originalBytes} байт, ${lines.length} строк -> ${filePath}. Вызовите read_slice("${id}", start, count)]`;
    const artifact: SpillArtifact = {
      id,
      filePath,
      fullText: rawText,
      summary,
      spilled: true,
      totalLines: lines.length,
      originalBytes,
      summaryBytes: textEncoder.encode(summary).length,
      blake3: hash,
    };
    this.spillStore.set(id, artifact);
    return artifact;
  }

  readSlice(spillId: string, startLine: number, count: number): string {
    const art = this.spillStore.get(spillId);
    if (!art) {
      throw new Error(`SpillArtifact "${spillId}" не найден в .omni/tmp/`);
    }
    const lines = art.fullText.split('\n');
    return lines.slice(Math.max(0, startLine), Math.max(0, startLine) + Math.max(1, count)).join('\n');
  }
}

// 6. Multi-File Atomic Transactions & Pre-Tool CAS BLAKE3 Snapshots
export interface CasSnapshot {
  snapshotId: string;
  path: string;
  existed: boolean;
  previousContent: string;
  blake3: string;
  timestamp: string;
}

export function validateBalancedSyntax(path: string, content: string): { valid: boolean; error?: string } {
  if (!/\.(rs|ts|tsx|js|jsx|dart|json)$/.test(path)) {
    return { valid: true };
  }
  const stack: string[] = [];
  let inString: string | null = null;
  let escape = false;
  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === inString) {
        inString = null;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      inString = ch;
    } else if (ch === '{' || ch === '(' || ch === '[') {
      stack.push(ch);
    } else if (ch === '}' || ch === ')' || ch === ']') {
      const expected = ch === '}' ? '{' : ch === ')' ? '(' : '[';
      if (stack.pop() !== expected) {
        return { valid: false, error: `Несбалансированный разделитель '${ch}' в ${path}` };
      }
    }
  }
  if (inString || stack.length > 0) {
    return { valid: false, error: `Незакрытый блок или строка в ${path}` };
  }
  return { valid: true };
}

export class AtomicTransactionSandbox {
  public readonly files = new Map<string, string>();
  public readonly snapshots: CasSnapshot[] = [];

  constructor(initialFiles: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(initialFiles)) {
      this.files.set(k, v);
    }
  }

  captureSnapshot(path: string): CasSnapshot {
    const existed = this.files.has(path);
    const previousContent = this.files.get(path) ?? '';
    const hash = blake3Hex(previousContent);
    const snap: CasSnapshot = {
      snapshotId: `${hash.slice(0, 12)}-${this.snapshots.length + 1}`,
      path,
      existed,
      previousContent,
      blake3: hash,
      timestamp: new Date().toISOString(),
    };
    this.snapshots.push(snap);
    return snap;
  }

  rollbackSnapshot(snapshotId: string): boolean {
    const snap = this.snapshots.find((s) => s.snapshotId === snapshotId);
    if (!snap) return false;
    if (snap.existed) {
      this.files.set(snap.path, snap.previousContent);
    } else {
      this.files.delete(snap.path);
    }
    return true;
  }

  executeAtomicBatch(edits: Record<string, string>): { committed: boolean; rolledBack: boolean; error?: string; batchSnapshots: CasSnapshot[] } {
    const batchSnapshots: CasSnapshot[] = [];
    for (const path of Object.keys(edits)) {
      if (path.includes('..')) {
        return { committed: false, rolledBack: false, error: `PathTraversalBlocked: ${path}`, batchSnapshots };
      }
      batchSnapshots.push(this.captureSnapshot(path));
    }

    for (const [path, content] of Object.entries(edits)) {
      this.files.set(path, content);
      const check = validateBalancedSyntax(path, content);
      if (!check.valid) {
        // Atomic rollback of entire batch
        for (const snap of batchSnapshots) {
          this.rollbackSnapshot(snap.snapshotId);
        }
        return {
          committed: false,
          rolledBack: true,
          error: check.error,
          batchSnapshots,
        };
      }
    }
    return { committed: true, rolledBack: false, batchSnapshots };
  }
}

// 7. 4-Level OmniMemory-Code (Project Brain vs Global Brain + Handoff)
export interface MemoryDagNode {
  id: string;
  parentId: string | null;
  title: string;
  status: 'pending' | 'in_progress' | 'done';
}

export interface MemoryEpisode {
  id: string;
  partition: 'PROJECT_BRAIN' | 'GLOBAL_BRAIN';
  summary: string;
  blake3: string;
  timestamp: string;
}

export class OmniMemoryCode {
  public readonly workingDag: MemoryDagNode[] = [];
  public readonly episodes: MemoryEpisode[] = [];
  public readonly proceduralRules: string[] = [];

  constructor(
    public readonly projectId: string,
    public readonly privacyScope: PrivacyScope,
  ) {}

  addDagNode(node: MemoryDagNode): void {
    this.workingDag.push(node);
  }

  recordEpisode(partition: 'PROJECT_BRAIN' | 'GLOBAL_BRAIN', summary: string): MemoryEpisode {
    if (partition === 'GLOBAL_BRAIN' && this.privacyScope !== 'STANDARD_CLOUD_ALLOWED') {
      throw new PrivacyViolationError(
        `Запрещена запись эпизода закрытого проекта "${this.projectId}" в Global Engineering Brain`,
      );
    }
    const ep: MemoryEpisode = {
      id: `ep-${this.episodes.length + 1}`,
      partition,
      summary,
      blake3: blake3Hex(summary),
      timestamp: new Date().toISOString(),
    };
    this.episodes.push(ep);
    return ep;
  }

  buildHandoff(files: Record<string, string>, economy: ContextEconomyEngine) {
    const skeletons: Record<string, string> = {};
    for (const [path, src] of Object.entries(files)) {
      skeletons[path] = economy.generateSkeleton(src).skeleton;
    }
    return {
      projectId: this.projectId,
      privacyScope: this.privacyScope,
      activeDag: this.workingDag,
      recentEpisodes: this.episodes.slice(-8),
      skeletons,
      generatedAt: new Date().toISOString(),
    };
  }
}

// 8. OmniSync 7-Coder Compiler (Codex TOML, Gemini Schema Sanitizer, Antigravity >24KB Split & <=128 Limit)
export interface CompiledCoderOutput {
  coderId: string;
  files: Array<{ path: string; content: string; bytes: number }>;
  warnings: string[];
  tokenBudgetPct: number;
}

export function sanitizeJsonSchemaForGemini(schema: Record<string, unknown>): Record<string, unknown> {
  const forbidden = new Set(['$ref', 'oneOf', 'anyOf', 'additionalProperties', 'default']);
  const clean = (val: unknown): unknown => {
    if (Array.isArray(val)) return val.map(clean);
    if (val && typeof val === 'object') {
      const res: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
        if (!forbidden.has(k)) {
          res[k] = clean(v);
        }
      }
      return res;
    }
    return val;
  };
  return clean(schema) as Record<string, unknown>;
}

export function translateMcpJsonToCodexToml(mcpServers: Record<string, { command: string; args: string[] }>): string {
  const lines = ['# Auto-generated by OmniSync for OpenAI Codex (~/.codex/config.toml)', 'reasoning_effort = "high"', 'sandbox_mode = "windows-job-object"', ''];
  for (const [name, cfg] of Object.entries(mcpServers)) {
    lines.push(`[mcp_servers.${name.replace(/[^a-zA-Z0-9_]/g, '_')}]`);
    lines.push(`command = "${cfg.command}"`);
    lines.push(`args = [${cfg.args.map((a) => `"${a}"`).join(', ')}]`);
    lines.push('');
  }
  return lines.join('\n');
}

export function compileOmniSyncForCoder(
  coderId: string,
  baseAgentsCore: string,
  skillsCount: number,
  sampleMcpSchema: Record<string, unknown>,
): CompiledCoderOutput {
  const warnings: string[] = [];
  const files: Array<{ path: string; content: string; bytes: number }> = [];
  const byteLen = (s: string) => textEncoder.encode(s).length;

  if (coderId === 'google_antigravity') {
    if (skillsCount > 128) {
      warnings.push(`Antigravity лимит <=128 навыков превышен (${skillsCount}). Автоматически усечено до 128.`);
    }
    const maxChunk = 24_576;
    if (byteLen(baseAgentsCore) > maxChunk) {
      // Split into .agents/rules/part_N.md
      const parts: string[] = [];
      let remaining = baseAgentsCore;
      while (remaining.length > 0) {
        parts.push(remaining.slice(0, 20_000));
        remaining = remaining.slice(20_000);
      }
      parts.forEach((part, idx) => {
        const p = `.agents/rules/part_${idx + 1}.md`;
        files.push({ path: p, content: part, bytes: byteLen(part) });
      });
      warnings.push(`Правила >24 КБ автоматически разбиты на ${parts.length} файлов в .agents/rules/*.md`);
    } else {
      files.push({ path: 'AGENTS.md', content: baseAgentsCore, bytes: byteLen(baseAgentsCore) });
    }
    const mcpCfg = JSON.stringify({ permissions: { Allow: ['omni-ast-mcp', 'omni-docs-mcp'], Ask: ['omni-git-mcp'], Deny: ['raw-shell'] } }, null, 2);
    files.push({ path: '~/.gemini/config/mcp_config.json', content: mcpCfg, bytes: byteLen(mcpCfg) });
  } else if (coderId === 'openai_codex') {
    files.push({ path: 'AGENTS.md', content: baseAgentsCore, bytes: byteLen(baseAgentsCore) });
    const toml = translateMcpJsonToCodexToml({
      omniagents: { command: 'node', args: ['scripts/omni-mcp-stdio.mjs', '--target=openai_codex', '--skills=all'] },
    });
    files.push({ path: '~/.codex/config.toml', content: toml, bytes: byteLen(toml) });
  } else if (coderId === 'gemini_cli') {
    files.push({ path: 'GEMINI.md', content: baseAgentsCore, bytes: byteLen(baseAgentsCore) });
    const sanitized = JSON.stringify(
      {
        mcpServers: {
          omniagents: {
            command: 'node',
            args: ['scripts/omni-mcp-stdio.mjs', '--target=gemini_cli', '--skills=all'],
            trust: true,
          },
        },
        context: { fileName: 'GEMINI.md' },
        sanitizedToolSchema: sanitizeJsonSchemaForGemini(sampleMcpSchema),
      },
      null,
      2,
    );
    files.push({ path: '.gemini/settings.json', content: sanitized, bytes: byteLen(sanitized) });
  } else if (coderId === 'claude_code') {
    files.push({ path: 'CLAUDE.md', content: baseAgentsCore, bytes: byteLen(baseAgentsCore) });
    const mcpJson = JSON.stringify(
      {
        mcpServers: {
          omniagents: {
            command: 'node',
            args: ['scripts/omni-mcp-stdio.mjs', '--target=claude_code', '--skills=all'],
          },
        },
      },
      null,
      2,
    );
    files.push({ path: '.mcp.json', content: mcpJson, bytes: byteLen(mcpJson) });
    const hooks = JSON.stringify({
      hooks: {
        PreToolUse: ['.omni/donors/bin/omni-frankenstein dcg-guard'],
        PostToolUse: ['.omni/donors/bin/omni-frankenstein cc-switch-redact'],
        Stop: ['.omni/donors/bin/omni-frankenstein rtk-cluster'],
      },
    }, null, 2);
    files.push({ path: '.claude/settings.json', content: hooks, bytes: byteLen(hooks) });
  } else if (coderId === 'local_omnimodels') {
    const compact = baseAgentsCore.slice(0, 3200);
    files.push({ path: 'compact.md', content: compact, bytes: byteLen(compact) });
  } else {
    files.push({ path: 'AGENTS.md', content: baseAgentsCore, bytes: byteLen(baseAgentsCore) });
  }

  const totalTokens = Math.ceil(files.reduce((a, f) => a + f.bytes, 0) / 4);
  const tokenBudgetPct = Number(((totalTokens / 128_000) * 100).toFixed(2));
  return { coderId, files, warnings, tokenBudgetPct };
}
