import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { blake3Hex, type PrivacyScope } from './core_engine';
import type { LlmModelEntry, LlmProviderProfile } from './models_and_registry';
import { scoreOmniRouteCandidates, type OmniRoutePersistedState } from './omniroute_gateway';

const execFileAsync = promisify(execFile);

// ============================================================================
// 1. REAL GIT WORKTREE ISOLATION + .worktreeinclude (ComposioHQ / agent-bridge)
// ============================================================================

export interface WorktreeInfo {
  slug: string;
  branch: string;
  worktreePath: string;
  relPath: string;
  headCommit: string;
  existsOnDisk: boolean;
  isMain: boolean;
  dirtyCount: number;
  copiedIncludes: string[];
}

export interface WorktreeActionResult {
  ok: boolean;
  slug: string;
  branch: string;
  relPath: string;
  worktreePath: string;
  copiedIncludes: string[];
  message: string;
  error?: string;
}

const SECRET_FILE_PATTERNS = [
  /^\.env(\..+)?$/i,
  /\.pem$/i,
  /\.key$/i,
  /\.p12$/i,
  /^id_(rsa|ed25519|ecdsa)/i,
  /credentials\.json$/i,
  /secrets\.json$/i,
];

export function isBlockedSecretInclude(relPath: string): boolean {
  const base = path.basename(relPath);
  if (SECRET_FILE_PATTERNS.some((rx) => rx.test(base))) return true;
  if (relPath.includes('..')) return true;
  return false;
}

export function parseWorktreeInclude(content: string): string[] {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith('!'));
}

export function sanitizeWorktreeSlug(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || `wt-${crypto.randomBytes(3).toString('hex')}`;
}

export function resolveSafeWorktreePath(workspaceRoot: string, slugRaw: string): {
  slug: string;
  baseDir: string;
  absPath: string;
  relPath: string;
} {
  const slug = sanitizeWorktreeSlug(slugRaw);
  const rootResolved = path.resolve(workspaceRoot);
  const baseDir = path.resolve(rootResolved, '.omni', 'worktrees');
  const absPath = path.resolve(baseDir, slug);
  if (!absPath.startsWith(baseDir + path.sep)) {
    throw new Error(`Недопустимый путь worktree за пределами ${baseDir}`);
  }
  const relPath = path.relative(rootResolved, absPath).replace(/\\/g, '/');
  return { slug, baseDir, absPath, relPath };
}

function matchSimpleGlob(relFile: string, pattern: string): boolean {
  const cleanPat = pattern.replace(/^\.\//, '').replace(/\/+$/, '');
  if (!cleanPat) return false;
  if (cleanPat === relFile || relFile.startsWith(cleanPat + '/')) return true;
  const escaped = cleanPat
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '::DBLSTAR::')
    .replace(/\*/g, '[^/]*')
    .replace(/::DBLSTAR::/g, '.*');
  return new RegExp(`^${escaped}$`, 'i').test(relFile);
}

export function copyWorktreeIncludes(sourceRoot: string, targetWorktree: string): string[] {
  const includeFile = path.join(sourceRoot, '.worktreeinclude');
  const patterns = fs.existsSync(includeFile)
    ? parseWorktreeInclude(fs.readFileSync(includeFile, 'utf8'))
    : ['tsconfig.json', 'package.json'];
  if (patterns.length === 0) return [];

  const copied: string[] = [];
  const walk = (dirRel: string, depth: number) => {
    if (depth > 3 || copied.length >= 24) return;
    const absDir = path.join(sourceRoot, dirRel);
    if (!fs.existsSync(absDir)) return;
    for (const ent of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === 'dist' || ent.name === '.omni') continue;
      const childRel = dirRel ? `${dirRel}/${ent.name}` : ent.name;
      if (isBlockedSecretInclude(childRel)) continue;
      if (ent.isDirectory()) {
        if (patterns.some((p) => p.replace(/\/+$/, '') === childRel || childRel.startsWith(p.replace(/\/+$/, '') + '/'))) {
          walk(childRel, depth + 1);
        } else if (depth === 0 && patterns.some((p) => p.includes('*') || p.includes('/'))) {
          walk(childRel, depth + 1);
        }
      } else if (ent.isFile()) {
        if (patterns.some((p) => matchSimpleGlob(childRel, p))) {
          const srcAbs = path.join(sourceRoot, childRel);
          const dstAbs = path.join(targetWorktree, childRel);
          if (!fs.existsSync(dstAbs)) {
            fs.mkdirSync(path.dirname(dstAbs), { recursive: true });
            fs.copyFileSync(srcAbs, dstAbs);
            copied.push(childRel);
          }
        }
      }
    }
  };
  walk('', 0);
  return copied;
}

export async function isGitWorkspace(workspaceRoot: string): Promise<boolean> {
  if (!fs.existsSync(path.join(workspaceRoot, '.git'))) return false;
  try {
    await execFileAsync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: workspaceRoot, timeout: 4000 });
    return true;
  } catch {
    return false;
  }
}

export async function createAgentWorktree(opts: {
  workspaceRoot: string;
  branchName?: string;
  slug?: string;
  baseRef?: string;
  autoInitGitIfMissing?: boolean;
}): Promise<WorktreeActionResult> {
  const slug = sanitizeWorktreeSlug(opts.slug || opts.branchName || `agent-${Date.now().toString(36)}`);
  const branch = (opts.branchName || `wt/${slug}`).replace(/[^a-zA-Z0-9/_-]+/g, '-');
  const resolved = resolveSafeWorktreePath(opts.workspaceRoot, slug);
  fs.mkdirSync(resolved.baseDir, { recursive: true });

  let hasGit = await isGitWorkspace(opts.workspaceRoot);
  if (!hasGit && opts.autoInitGitIfMissing) {
    await execFileAsync('git', ['init'], { cwd: opts.workspaceRoot, timeout: 5000 });
    await execFileAsync('git', ['config', 'user.email', 'omniagents@local.dev'], { cwd: opts.workspaceRoot, timeout: 3000 });
    await execFileAsync('git', ['config', 'user.name', 'OmniAgents OS'], { cwd: opts.workspaceRoot, timeout: 3000 });
    await execFileAsync('git', ['add', '-A'], { cwd: opts.workspaceRoot, timeout: 8000 });
    await execFileAsync('git', ['commit', '-m', 'chore: initial baseline for worktrees', '--allow-empty'], {
      cwd: opts.workspaceRoot,
      timeout: 8000,
    });
    hasGit = true;
  }

  if (!hasGit) {
    return {
      ok: false,
      slug: resolved.slug,
      branch,
      relPath: resolved.relPath,
      worktreePath: resolved.absPath,
      copiedIncludes: [],
      message: 'Текущий каталог не инициализирован как Git-репозиторий (.git отсутствует).',
      error: 'NOT_A_GIT_REPO',
    };
  }

  try {
    if (fs.existsSync(resolved.absPath)) {
      const copied = copyWorktreeIncludes(opts.workspaceRoot, resolved.absPath);
      return {
        ok: true,
        slug: resolved.slug,
        branch,
        relPath: resolved.relPath,
        worktreePath: resolved.absPath,
        copiedIncludes: copied,
        message: `Worktree уже существует и синхронизирован: ${resolved.relPath}`,
      };
    }

    // Check if branch already exists
    let branchExists = false;
    try {
      await execFileAsync('git', ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`], {
        cwd: opts.workspaceRoot,
        timeout: 3000,
      });
      branchExists = true;
    } catch {
      branchExists = false;
    }

    const args = branchExists
      ? ['worktree', 'add', resolved.absPath, branch]
      : ['worktree', 'add', '-b', branch, resolved.absPath, opts.baseRef || 'HEAD'];
    await execFileAsync('git', args, { cwd: opts.workspaceRoot, timeout: 12000 });

    const copiedIncludes = copyWorktreeIncludes(opts.workspaceRoot, resolved.absPath);
    return {
      ok: true,
      slug: resolved.slug,
      branch,
      relPath: resolved.relPath,
      worktreePath: resolved.absPath,
      copiedIncludes,
      message: `Создан изолированный Git worktree ${resolved.relPath} (ветка ${branch}, скопировано include: ${copiedIncludes.length}).`,
    };
  } catch (err) {
    return {
      ok: false,
      slug: resolved.slug,
      branch,
      relPath: resolved.relPath,
      worktreePath: resolved.absPath,
      copiedIncludes: [],
      message: `Ошибка создания git worktree: ${(err as Error).message}`,
      error: (err as Error).message,
    };
  }
}

export async function listAgentWorktrees(workspaceRoot: string): Promise<{
  gitAvailable: boolean;
  worktrees: WorktreeInfo[];
}> {
  const gitAvailable = await isGitWorkspace(workspaceRoot);
  if (!gitAvailable) {
    return { gitAvailable: false, worktrees: [] };
  }
  const { stdout } = await execFileAsync('git', ['worktree', 'list', '--porcelain'], {
    cwd: workspaceRoot,
    timeout: 5000,
  });
  const blocks = stdout.trim().split(/\n\s*\n/).filter(Boolean);
  const rootResolved = path.resolve(workspaceRoot);
  const worktrees: WorktreeInfo[] = [];

  for (const block of blocks) {
    const lines = block.split(/\r?\n/);
    let wtPath = '';
    let headCommit = '';
    let branch = 'detached';
    for (const line of lines) {
      if (line.startsWith('worktree ')) wtPath = line.slice(9).trim();
      else if (line.startsWith('HEAD ')) headCommit = line.slice(5).trim().slice(0, 8);
      else if (line.startsWith('branch ')) branch = line.slice(7).trim().replace(/^refs\/heads\//, '');
    }
    if (!wtPath) continue;
    const isMain = path.resolve(wtPath) === rootResolved;
    const slug = isMain ? 'main' : path.basename(wtPath);
    let dirtyCount = 0;
    const existsOnDisk = fs.existsSync(wtPath);
    if (existsOnDisk) {
      try {
        const st = await execFileAsync('git', ['status', '--porcelain'], { cwd: wtPath, timeout: 3000 });
        dirtyCount = st.stdout.split(/\r?\n/).filter((l) => l.trim()).length;
      } catch {
        dirtyCount = 0;
      }
    }
    worktrees.push({
      slug,
      branch,
      worktreePath: wtPath,
      relPath: isMain ? '.' : path.relative(rootResolved, wtPath).replace(/\\/g, '/'),
      headCommit,
      existsOnDisk,
      isMain,
      dirtyCount,
      copiedIncludes: [],
    });
  }
  return { gitAvailable: true, worktrees };
}

export async function getWorktreeDiff(workspaceRoot: string, slugRaw: string): Promise<{
  ok: boolean;
  slug: string;
  branch: string;
  statusShort: string;
  diff: string;
}> {
  const resolved = resolveSafeWorktreePath(workspaceRoot, slugRaw);
  if (!fs.existsSync(resolved.absPath)) {
    throw new Error(`Worktree не найден: ${resolved.relPath}`);
  }
  const [stRes, diffRes, brRes] = await Promise.all([
    execFileAsync('git', ['status', '-sb'], { cwd: resolved.absPath, timeout: 4000 }),
    execFileAsync('git', ['diff', 'HEAD'], { cwd: resolved.absPath, timeout: 6000, maxBuffer: 1024 * 1024 }).catch(
      () => ({ stdout: '' }),
    ),
    execFileAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: resolved.absPath, timeout: 3000 }),
  ]);
  return {
    ok: true,
    slug: resolved.slug,
    branch: brRes.stdout.trim(),
    statusShort: stRes.stdout.trim(),
    diff: diffRes.stdout.slice(0, 24_000),
  };
}

export async function mergeAgentWorktree(opts: {
  workspaceRoot: string;
  slug: string;
  commitMessage?: string;
}): Promise<{ ok: boolean; mergedBranch: string; commitHash?: string; output: string }> {
  const resolved = resolveSafeWorktreePath(opts.workspaceRoot, opts.slug);
  if (!fs.existsSync(resolved.absPath)) {
    throw new Error(`Worktree не найден: ${resolved.relPath}`);
  }
  const brRes = await execFileAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
    cwd: resolved.absPath,
    timeout: 3000,
  });
  const branch = brRes.stdout.trim();
  const stRes = await execFileAsync('git', ['status', '--porcelain'], { cwd: resolved.absPath, timeout: 3000 });
  if (stRes.stdout.trim()) {
    await execFileAsync('git', ['add', '-A'], { cwd: resolved.absPath, timeout: 6000 });
    // Unstage local untracked overlay files copied via .worktreeinclude so merge into main workspace never collides
    const includeFile = path.join(opts.workspaceRoot, '.worktreeinclude');
    const includePatterns = fs.existsSync(includeFile)
      ? parseWorktreeInclude(fs.readFileSync(includeFile, 'utf8'))
      : [];
    const rootUntrackedRes = await execFileAsync('git', ['ls-files', '--others', '--exclude-standard'], {
      cwd: opts.workspaceRoot,
      timeout: 3000,
    }).catch(() => ({ stdout: '' }));
    const rootUntracked = rootUntrackedRes.stdout
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const toUnstage = rootUntracked.filter((f) => includePatterns.some((p) => matchSimpleGlob(f, p)));
    if (toUnstage.length > 0) {
      await execFileAsync('git', ['reset', 'HEAD', '--', ...toUnstage], {
        cwd: resolved.absPath,
        timeout: 3000,
      }).catch(() => null);
    }
    const stagedRes = await execFileAsync('git', ['diff', '--cached', '--name-only'], {
      cwd: resolved.absPath,
      timeout: 3000,
    });
    if (stagedRes.stdout.trim()) {
      await execFileAsync(
        'git',
        ['commit', '-m', opts.commitMessage || `feat(agent-wt): merge worktree ${resolved.slug}`],
        { cwd: resolved.absPath, timeout: 6000 },
      );
    }
  }
  const mergeRes = await execFileAsync('git', ['merge', '--no-ff', branch, '-m', `Merge worktree ${branch}`], {
    cwd: opts.workspaceRoot,
    timeout: 10000,
  });
  const headRes = await execFileAsync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: opts.workspaceRoot,
    timeout: 3000,
  });
  return {
    ok: true,
    mergedBranch: branch,
    commitHash: headRes.stdout.trim(),
    output: mergeRes.stdout.trim() || `Ветка ${branch} успешно влита в основной репозиторий`,
  };
}

export async function removeAgentWorktree(workspaceRoot: string, slugRaw: string, deleteBranch = false): Promise<{
  ok: boolean;
  slug: string;
  removedBranch?: string;
}> {
  const resolved = resolveSafeWorktreePath(workspaceRoot, slugRaw);
  let branch = '';
  if (fs.existsSync(resolved.absPath)) {
    try {
      const br = await execFileAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
        cwd: resolved.absPath,
        timeout: 3000,
      });
      branch = br.stdout.trim();
    } catch {
      branch = '';
    }
    await execFileAsync('git', ['worktree', 'remove', '--force', resolved.absPath], {
      cwd: workspaceRoot,
      timeout: 8000,
    });
  }
  if (deleteBranch && branch && branch !== 'HEAD' && branch !== 'main' && branch !== 'master') {
    await execFileAsync('git', ['branch', '-D', branch], { cwd: workspaceRoot, timeout: 4000 }).catch(() => null);
  }
  return { ok: true, slug: resolved.slug, removedBranch: branch || undefined };
}

// ============================================================================
// 2. TWO-WAY P2P MULTI-AGENT BRIDGE + LOOP GUARD (KeeVeeG/multi-agent-bridge)
// ============================================================================

export interface P2PBridgeMessage {
  id: string;
  channelId: string;
  fromSessionId: string;
  fromCoder: string;
  toSessionId: string;
  toCoder: string;
  prompt: string;
  contextExcerpt?: string;
  replyExcerpt?: string;
  hopIndex: number;
  maxHops: number;
  loopBlocked: boolean;
  status: 'delivered' | 'executed' | 'loop_blocked' | 'error';
  createdAt: string;
  blake3Proof: string;
}

export interface P2PBridgeChannel {
  id: string;
  pairKey: string;
  sessionA: string;
  sessionB: string;
  maxHops: number;
  messages: P2PBridgeMessage[];
  updatedAt: string;
}

const P2P_CHANNELS_FILE = path.join('.omni', 'remote-bridge', 'p2p-channels.json');

export function canonicalPairKey(sessionA: string, sessionB: string): string {
  return [sessionA.trim(), sessionB.trim()].sort().join('::');
}

export function loadP2PBridgeChannels(workspaceRoot: string = process.cwd()): P2PBridgeChannel[] {
  const full = path.join(workspaceRoot, P2P_CHANNELS_FILE);
  if (!fs.existsSync(full)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(full, 'utf8')) as { channels?: P2PBridgeChannel[] };
    return Array.isArray(parsed.channels) ? parsed.channels : [];
  } catch {
    return [];
  }
}

export function saveP2PBridgeChannels(channels: P2PBridgeChannel[], workspaceRoot: string = process.cwd()): void {
  const full = path.join(workspaceRoot, P2P_CHANNELS_FILE);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify({ channels, updatedAt: new Date().toISOString() }, null, 2), 'utf8');
}

export function evaluateP2PLoopGuard(
  existingMessages: P2PBridgeMessage[],
  fromSessionId: string,
  toSessionId: string,
  maxHops = 4,
): { allowed: boolean; hopIndex: number; reason?: string } {
  if (fromSessionId === toSessionId) {
    return { allowed: false, hopIndex: 1, reason: 'Нельзя отправить P2P handoff в ту же самую сессию.' };
  }
  const recentWindowMs = 15 * 60 * 1000;
  const now = Date.now();
  const recent = existingMessages.filter(
    (m) => !m.loopBlocked && now - new Date(m.createdAt).getTime() <= recentWindowMs,
  );
  const hopIndex = recent.length + 1;
  if (hopIndex > maxHops) {
    return {
      allowed: false,
      hopIndex,
      reason: `P2P Loop Guard: превышен лимит ping-pong переходов (${hopIndex} > maxHops=${maxHops}) за 15 мин.`,
    };
  }
  return { allowed: true, hopIndex };
}

export function recordP2PHandoff(opts: {
  workspaceRoot?: string;
  fromSessionId: string;
  fromCoder: string;
  toSessionId: string;
  toCoder: string;
  prompt: string;
  contextExcerpt?: string;
  replyExcerpt?: string;
  maxHops?: number;
  status?: P2PBridgeMessage['status'];
}): { channel: P2PBridgeChannel; message: P2PBridgeMessage; channels: P2PBridgeChannel[] } {
  const root = opts.workspaceRoot ?? process.cwd();
  const channels = loadP2PBridgeChannels(root);
  const pairKey = canonicalPairKey(opts.fromSessionId, opts.toSessionId);
  const maxHops = Math.min(12, Math.max(1, Number(opts.maxHops ?? 4)));
  let channel = channels.find((c) => c.pairKey === pairKey);
  if (!channel) {
    channel = {
      id: `p2p-${crypto.randomBytes(3).toString('hex')}`,
      pairKey,
      sessionA: opts.fromSessionId,
      sessionB: opts.toSessionId,
      maxHops,
      messages: [],
      updatedAt: new Date().toISOString(),
    };
    channels.unshift(channel);
  } else {
    channel.maxHops = maxHops;
  }

  const guard = evaluateP2PLoopGuard(channel.messages, opts.fromSessionId, opts.toSessionId, maxHops);
  const msg: P2PBridgeMessage = {
    id: `handoff-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
    channelId: channel.id,
    fromSessionId: opts.fromSessionId,
    fromCoder: opts.fromCoder,
    toSessionId: opts.toSessionId,
    toCoder: opts.toCoder,
    prompt: opts.prompt.slice(0, 4000),
    contextExcerpt: opts.contextExcerpt?.slice(0, 1200),
    replyExcerpt: opts.replyExcerpt?.slice(0, 1600),
    hopIndex: guard.hopIndex,
    maxHops,
    loopBlocked: !guard.allowed,
    status: !guard.allowed ? 'loop_blocked' : opts.status ?? 'delivered',
    createdAt: new Date().toISOString(),
    blake3Proof: blake3Hex(`${pairKey}:${opts.prompt}:${guard.hopIndex}`).slice(0, 24),
  };

  channel.messages = [...channel.messages, msg].slice(-40);
  channel.updatedAt = msg.createdAt;
  saveP2PBridgeChannels(channels, root);
  return { channel, message: msg, channels };
}

// ============================================================================
// 3. TASK-AWARE SUB-ROUTER & SESSION SPEND CAP (musistudio/claude-code-router)
// ============================================================================

export type SubRouterTaskType = 'thinking' | 'background' | 'longContext' | 'codeEdit' | 'webSearch' | 'default';

export interface TaskSubRouteResolution {
  taskType: SubRouterTaskType;
  recommendedCombo: string;
  selectedModelId: string;
  selectedProviderId: string;
  estimatedPromptTokens: number;
  estimatedCostUsd: number;
  sessionSpendUsd: number;
  spendCapUsd: number | null;
  capExceeded: boolean;
  downgradedForCap: boolean;
  reason: string;
}

export function classifyTaskRouteType(prompt: string, executionMode?: string, contextTokens = 0): SubRouterTaskType {
  const lower = String(prompt || '').toLowerCase();
  if (contextTokens >= 48_000 || prompt.length >= 16_000) return 'longContext';
  if (
    executionMode === 'plan' ||
    /(архитектур|анализ|почему|уязвим|инвариант|theorem|race|deadlock|design|think|reason)/i.test(lower)
  ) {
    return 'thinking';
  }
  if (/(поиск|найди в сети|web|docs|arXiv|research|документац|changelog)/i.test(lower)) return 'webSearch';
  if (/(diff|патч|исправ|добавь|refactor|рефактор|фикс|implement|write|patch)/i.test(lower)) return 'codeEdit';
  if (/(кратко|суммариз|status|list|ping|format|lint|check|commit message)/i.test(lower)) return 'background';
  return 'default';
}

export function resolveTaskSubRoute(opts: {
  prompt: string;
  executionMode?: string;
  contextTokens?: number;
  sessionSpendUsd?: number;
  spendCapUsd?: number;
  omniState: OmniRoutePersistedState;
  providers: LlmProviderProfile[];
  models: LlmModelEntry[];
  privacyScope: PrivacyScope;
  env?: NodeJS.ProcessEnv;
}): TaskSubRouteResolution {
  const estimatedPromptTokens = Math.max(200, Math.ceil(opts.prompt.length / 3.5) + Number(opts.contextTokens ?? 0));
  const taskType = classifyTaskRouteType(opts.prompt, opts.executionMode, estimatedPromptTokens);
  const spendUsd = Number(opts.sessionSpendUsd ?? 0);
  const cap = typeof opts.spendCapUsd === 'number' && opts.spendCapUsd > 0 ? opts.spendCapUsd : null;

  const comboByTask: Record<SubRouterTaskType, string> = {
    thinking: 'omniroute/coding-best',
    codeEdit: 'omniroute/coding-best',
    longContext: 'omniroute/auto',
    webSearch: 'omniroute/balanced',
    background: 'omniroute/cost-saver',
    default: 'omniroute/auto',
  };

  let recommendedCombo = comboByTask[taskType] || 'omniroute/auto';
  let downgradedForCap = false;
  let capExceeded = false;

  if (cap !== null) {
    if (spendUsd >= cap) {
      capExceeded = true;
      recommendedCombo = 'omniroute/local-first';
      downgradedForCap = true;
    } else if (spendUsd >= cap * 0.8) {
      recommendedCombo = 'omniroute/cost-saver';
      downgradedForCap = true;
    }
  }

  const scored = scoreOmniRouteCandidates({
    omniState: opts.omniState,
    providers: opts.providers,
    models: opts.models,
    requestedModel: recommendedCombo,
    privacyScope: capExceeded ? 'LOCAL_ONLY_PREFER' as PrivacyScope : opts.privacyScope,
    env: opts.env,
  });

  const best =
    (capExceeded ? scored.candidates.find((c) => c.eligible && c.isLocal) : undefined) ||
    scored.candidates.find((c) => c.eligible && c.providerId !== 'prov-omniroute') ||
    scored.candidates[0];

  const estCostPer1k = best?.isLocal ? 0 : taskType === 'background' ? 0.0005 : 0.003;
  const estimatedCostUsd = Number(((estimatedPromptTokens / 1000) * estCostPer1k).toFixed(5));

  return {
    taskType,
    recommendedCombo,
    selectedModelId: best?.modelId || 'qwen2.5-coder:7b',
    selectedProviderId: best?.providerId || 'prov-ollama',
    estimatedPromptTokens,
    estimatedCostUsd,
    sessionSpendUsd: spendUsd,
    spendCapUsd: cap,
    capExceeded,
    downgradedForCap,
    reason: capExceeded
      ? `Достигнут лимит сессии ($${spendUsd.toFixed(3)} / $${cap?.toFixed(2)}) — переключение на локальный Tier 0.`
      : downgradedForCap
        ? `Бюджет близок к лимиту (>80%) — экономный суб-маршрут ${recommendedCombo}.`
        : `Задача «${taskType}» направлена в ${recommendedCombo} → ${best?.modelId || 'default'}.`,
  };
}

// ============================================================================
// 4. AGENT CLIENT PROTOCOL (ACP) JSON-RPC 2.0 ENGINE (kodizm/acp)
// ============================================================================

export interface AcpRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface AcpSessionDelegate {
  listSessions: () => Array<{
    id: string;
    title: string;
    coder: string;
    model: string;
    status: string;
    workspaceDir: string;
    updatedAt: string;
  }>;
  createSession: (opts: { coder: string; title?: string; cwd?: string }) => {
    id: string;
    title: string;
    coder: string;
    model: string;
    workspaceDir: string;
  };
  promptSession: (opts: { sessionId: string; prompt: string; coder?: string }) => Promise<{
    reply: string;
    toolCallsCount: number;
    backendUsed?: string;
  }>;
  cancelSession: (sessionId: string) => boolean;
}

export async function handleAcpJsonRpc(
  req: AcpRpcRequest,
  delegate: AcpSessionDelegate,
): Promise<{
  jsonrpc: '2.0';
  id: string | number | null;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}> {
  const id = req.id ?? null;
  const method = String(req.method || '').trim();
  const params = req.params ?? {};

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2026-01-acp',
        agentInfo: {
          name: 'omniagents-acp-bridge',
          version: '1.0.0',
          supportedCoders: ['claude_code', 'codex', 'opencode', 'cursor', 'antigravity', 'omnicoder'],
        },
        agentCapabilities: {
          loadSession: true,
          promptCapabilities: { embeddedContext: true, worktreeIsolation: true, p2pHandoff: true },
        },
      },
    };
  }

  if (method === 'session/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        sessions: delegate.listSessions(),
      },
    };
  }

  if (method === 'session/new') {
    const coder = String(params.coder || 'claude_code');
    const title = typeof params.title === 'string' ? params.title : undefined;
    const cwd = typeof params.cwd === 'string' ? params.cwd : undefined;
    const created = delegate.createSession({ coder, title, cwd });
    return {
      jsonrpc: '2.0',
      id,
      result: {
        sessionId: created.id,
        coder: created.coder,
        model: created.model,
        cwd: created.workspaceDir,
        session: created,
      },
    };
  }

  if (method === 'session/prompt') {
    const sessionId = String(params.sessionId || '').trim();
    const promptArr = Array.isArray(params.prompt) ? params.prompt : null;
    const textFromParts = promptArr
      ? promptArr
          .map((p) => (typeof p === 'object' && p && 'text' in p ? String((p as { text?: string }).text || '') : String(p)))
          .join('\n')
      : '';
    const promptText = String(params.text || textFromParts || params.message || '').trim();
    if (!sessionId || !promptText) {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: 'ACP session/prompt требует sessionId и text/prompt' },
      };
    }
    const out = await delegate.promptSession({
      sessionId,
      prompt: promptText,
      coder: typeof params.coder === 'string' ? params.coder : undefined,
    });
    return {
      jsonrpc: '2.0',
      id,
      result: {
        stopReason: 'end_turn',
        sessionId,
        outputText: out.reply,
        toolCallsCount: out.toolCallsCount,
        backendUsed: out.backendUsed,
      },
    };
  }

  if (method === 'session/cancel') {
    const sessionId = String(params.sessionId || '').trim();
    const cancelled = delegate.cancelSession(sessionId);
    return {
      jsonrpc: '2.0',
      id,
      result: { sessionId, cancelled },
    };
  }

  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Метод ACP не поддерживается: ${method}` },
  };
}
