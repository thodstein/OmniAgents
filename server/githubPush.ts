import fs from 'node:fs';
import path from 'node:path';
import { blake3Hex } from '../src/engine/core_engine';

export interface GitHubPushFile {
  path: string;
  sizeBytes: number;
  blake3: string;
  encoding?: 'utf-8' | 'base64';
}

export interface CollectedPushFile {
  relPath: string;
  content: string;
  rawBuffer: Buffer;
  encoding: 'utf-8' | 'base64';
  sizeBytes: number;
  blake3: string;
}

export interface SkippedPushFile {
  path: string;
  reason: string;
}

export interface GitHubPushInput {
  workspaceRoot: string;
  owner: string;
  repo: string;
  branch: string;
  baseBranch?: string;
  commitMessage?: string;
  token?: string | null;
  dryRun?: boolean;
  maxFiles?: number;
}

export interface GitHubPushResult {
  ok: boolean;
  dryRun: boolean;
  owner: string;
  repo: string;
  branch: string;
  baseBranch: string;
  commitMessage: string;
  filesCount: number;
  binaryCount: number;
  totalBytes: number;
  dirCounts: Record<string, number>;
  skippedFiles: SkippedPushFile[];
  treeBlake3: string;
  filesPreview: GitHubPushFile[];
  commitSha?: string;
  branchUrl?: string;
  compareUrl?: string;
  createdNewBranch?: boolean;
  error?: string;
}

const SAFE_OWNER_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const SAFE_REPO_RE = /^[A-Za-z0-9._-]{1,100}$/;
const SAFE_BRANCH_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$/;

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'target',
  '.aistudio',
  '.playwright-cli',
  'tmp',
]);

const SKIP_FILES = new Set([
  '.env',
  '.env.local',
  '.env.production',
  'state.json',
  'state.json.bak',
]);

const TEXT_EXTS = /\.(ts|tsx|js|mjs|cjs|rs|toml|md|json|jsonl|yml|yaml|patch|sh|py|dart|html|css|svg|txt|lock|kt|kts|xml|gradle|properties|typ|sql|ps1|webmanifest)$/i;
const BINARY_EXTS = /\.(png|jpg|jpeg|webp|ico|gif|woff2|woff|ttf|zip|omnimod|gz|zst|gguf)$/i;

const MAX_TEXT_BYTES = 2_000_000;
const MAX_BINARY_BYTES = 5_000_000;

export function validateGitHubTarget(owner: string, repo: string, branch: string): { valid: boolean; error?: string } {
  if (!SAFE_OWNER_RE.test(owner)) {
    return { valid: false, error: 'Некорректное имя владельца/организации GitHub.' };
  }
  if (!SAFE_REPO_RE.test(repo) || repo.includes('..')) {
    return { valid: false, error: 'Некорректное имя репозитория GitHub.' };
  }
  if (!SAFE_BRANCH_RE.test(branch) || branch.includes('..') || branch.endsWith('.lock') || branch.endsWith('/')) {
    return { valid: false, error: 'Некорректное имя ветки Git.' };
  }
  return { valid: true };
}

export function computeDirCounts(paths: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const relPath of paths) {
    const top = relPath.includes('/') ? relPath.slice(0, relPath.indexOf('/')) : '(root)';
    counts[top] = (counts[top] ?? 0) + 1;
  }
  return Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
}

export function collectPushableWorkspaceFilesWithMeta(
  workspaceRoot: string,
  maxFiles = 1000,
): { files: CollectedPushFile[]; skippedFiles: SkippedPushFile[]; dirCounts: Record<string, number>; binaryCount: number } {
  const collected: CollectedPushFile[] = [];
  const skippedFiles: SkippedPushFile[] = [];
  const resolvedRoot = path.resolve(workspaceRoot);

  const shouldSkipRel = (rel: string): string | null => {
    const low = rel.toLowerCase();
    if (low.includes('.omni/secrets') || low.includes('.omni/tmp') || low.includes('.omni/state.json')) return 'runtime-excluded';
    if (low.includes('.omni/donors/bin/')) return 'donor-binary-excluded';
    if (low.includes('.env') && !low.endsWith('.env.example')) return 'secret-env-excluded';
    return null;
  };

  const pushFile = (absPath: string, relPath: string) => {
    const baseName = path.basename(absPath);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(absPath);
    } catch {
      return;
    }

    const isSpecialText = baseName === '.env.example' || baseName === '.gitignore' || baseName === 'Dockerfile';
    const isBinary = BINARY_EXTS.test(baseName);
    const isText = TEXT_EXTS.test(baseName) || isSpecialText;

    if (!isText && !isBinary) {
      skippedFiles.push({ path: relPath, reason: 'unsupported-extension' });
      return;
    }

    try {
      const rawBuffer = fs.readFileSync(absPath);
      if (isBinary) {
        if (stat.size > MAX_BINARY_BYTES) {
          skippedFiles.push({ path: relPath, reason: `too-large (${stat.size}B > ${MAX_BINARY_BYTES}B)` });
          return;
        }
        collected.push({
          relPath,
          content: rawBuffer.toString('base64'),
          rawBuffer,
          encoding: 'base64',
          sizeBytes: rawBuffer.length,
          blake3: blake3Hex(rawBuffer),
        });
        return;
      }

      if (stat.size > MAX_TEXT_BYTES) {
        skippedFiles.push({ path: relPath, reason: `too-large (${stat.size}B > ${MAX_TEXT_BYTES}B)` });
        return;
      }

      const content = rawBuffer.toString('utf-8');
      if (content.includes('\u0000')) {
        skippedFiles.push({ path: relPath, reason: 'binary-nul-in-text' });
        return;
      }
      collected.push({
        relPath,
        content,
        rawBuffer,
        encoding: 'utf-8',
        sizeBytes: rawBuffer.length,
        blake3: blake3Hex(rawBuffer),
      });
    } catch {
      skippedFiles.push({ path: relPath, reason: 'read-error' });
    }
  };

  const walk = (absDir: string, relDir: string) => {
    if (collected.length >= maxFiles) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      return;
    }
    for (const ent of entries) {
      if (collected.length >= maxFiles) return;
      if (SKIP_DIRS.has(ent.name)) continue;
      if (SKIP_FILES.has(ent.name)) continue;
      if (ent.name.startsWith('.env') && ent.name !== '.env.example') continue;

      const nextRel = relDir ? `${relDir}/${ent.name}` : ent.name;
      const skipReason = shouldSkipRel(nextRel);
      if (skipReason) continue;

      const nextAbs = path.resolve(absDir, ent.name);
      if (!nextAbs.startsWith(resolvedRoot + path.sep)) continue;

      if (ent.isDirectory()) {
        walk(nextAbs, nextRel);
      } else {
        pushFile(nextAbs, nextRel);
      }
    }
  };

  const topTargets = [
    '.github',
    '.cursor',
    '.codex',
    '.gemini',
    'canonical',
    'patches',
    'crates',
    'server',
    'src',
    'scripts',
    'skills',
    'mobile',
    'sidecar',
    'distill',
    'archive',
    'public',
    'README.md',
    'AGENTS.md',
    'LICENSE',
    'package.json',
    'tsconfig.json',
    'vite.config.ts',
    'index.html',
    '.env.example',
    '.gitignore',
    '.mcp.json',
    'metadata.json',
    'opencode.json',
    'server.ts',
    'Cargo.toml',
    'Cargo.lock',
    'bun.lock',
  ];

  for (const target of topTargets) {
    if (collected.length >= maxFiles) break;
    const abs = path.resolve(resolvedRoot, target);
    if (!abs.startsWith(resolvedRoot + path.sep) || !fs.existsSync(abs)) continue;
    const stat = fs.statSync(abs);
    if (stat.isDirectory()) {
      walk(abs, target);
    } else {
      pushFile(abs, target);
    }
  }

  const binaryCount = collected.filter((f) => f.encoding === 'base64').length;
  const dirCounts = computeDirCounts(collected.map((f) => f.relPath));
  return { files: collected, skippedFiles, dirCounts, binaryCount };
}

export function collectPushableWorkspaceFiles(
  workspaceRoot: string,
  maxFiles = 1000,
): CollectedPushFile[] {
  return collectPushableWorkspaceFilesWithMeta(workspaceRoot, maxFiles).files;
}

async function githubApiJson<T>(
  urlPath: string,
  token: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T; errorText?: string }> {
  const resp = await fetch(`https://api.github.com${urlPath}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'OmniAgents-OS-v8.1',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    return { ok: false, status: resp.status, data: {} as T, errorText: errText.slice(0, 260) };
  }
  const data = (await resp.json()) as T;
  return { ok: true, status: resp.status, data };
}

export async function pushWorkspaceToGitHub(input: GitHubPushInput): Promise<GitHubPushResult> {
  const owner = input.owner.trim();
  const repo = input.repo.trim();
  const branch = input.branch.trim();
  const baseBranch = (input.baseBranch?.trim() || 'main');
  const commitMessage = (input.commitMessage?.trim() || `feat: sync OmniAgents OS v8.1 (${branch})`).slice(0, 200);

  const check = validateGitHubTarget(owner, repo, branch);
  if (!check.valid) {
    return {
      ok: false,
      dryRun: Boolean(input.dryRun),
      owner,
      repo,
      branch,
      baseBranch,
      commitMessage,
      filesCount: 0,
      binaryCount: 0,
      totalBytes: 0,
      dirCounts: {},
      skippedFiles: [],
      treeBlake3: '',
      filesPreview: [],
      error: check.error,
    };
  }

  const { files, skippedFiles, dirCounts, binaryCount } = collectPushableWorkspaceFilesWithMeta(
    input.workspaceRoot,
    input.maxFiles ?? 1000,
  );
  const totalBytes = files.reduce((acc, f) => acc + f.sizeBytes, 0);
  const treeBlake3 = blake3Hex(files.map((f) => `${f.relPath}:${f.blake3}`).join('|'));
  const filesPreview: GitHubPushFile[] = files.slice(0, 500).map((f) => ({
    path: f.relPath,
    sizeBytes: f.sizeBytes,
    blake3: f.blake3,
    encoding: f.encoding,
  }));

  if (input.dryRun) {
    return {
      ok: true,
      dryRun: true,
      owner,
      repo,
      branch,
      baseBranch,
      commitMessage,
      filesCount: files.length,
      binaryCount,
      totalBytes,
      dirCounts,
      skippedFiles,
      treeBlake3,
      filesPreview,
      branchUrl: `https://github.com/${owner}/${repo}/tree/${encodeURIComponent(branch)}`,
      compareUrl: `https://github.com/${owner}/${repo}/compare/${encodeURIComponent(baseBranch)}...${encodeURIComponent(branch)}`,
    };
  }

  if (!input.token) {
    return {
      ok: false,
      dryRun: false,
      owner,
      repo,
      branch,
      baseBranch,
      commitMessage,
      filesCount: files.length,
      binaryCount,
      totalBytes,
      dirCounts,
      skippedFiles,
      treeBlake3,
      filesPreview,
      error: 'Подключите GitHub через OAuth или задайте GITHUB_TOKEN в Settings > Secrets.',
    };
  }

  const repoEnc = `${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  // 1. Resolve target or base branch HEAD
  let branchExists = false;
  let parentSha = '';
  const targetRef = await githubApiJson<{ object: { sha: string } }>(
    `/repos/${repoEnc}/git/ref/heads/${encodeURIComponent(branch)}`,
    input.token,
  );
  if (targetRef.ok && targetRef.data?.object?.sha) {
    branchExists = true;
    parentSha = targetRef.data.object.sha;
  } else {
    const baseRef = await githubApiJson<{ object: { sha: string } }>(
      `/repos/${repoEnc}/git/ref/heads/${encodeURIComponent(baseBranch)}`,
      input.token,
    );
    if (!baseRef.ok || !baseRef.data?.object?.sha) {
      const emptyHint =
        baseRef.status === 409
          ? ' Репозиторий пуст — создайте в нём первый файл (например, README.md) на GitHub или скачайте Git Push Bundle (.zip) и выполните push-to-github.sh.'
          : '';
      return {
        ok: false,
        dryRun: false,
        owner,
        repo,
        branch,
        baseBranch,
        commitMessage,
        filesCount: files.length,
        binaryCount,
        totalBytes,
        dirCounts,
        skippedFiles,
        treeBlake3,
        filesPreview,
        error: `Не удалось получить базовую ветку "${baseBranch}" (HTTP ${baseRef.status}): ${baseRef.errorText || 'проверьте доступ к репозиторию'}.${emptyHint}`,
      };
    }
    parentSha = baseRef.data.object.sha;
  }

  const parentCommit = await githubApiJson<{ tree: { sha: string } }>(
    `/repos/${repoEnc}/git/commits/${parentSha}`,
    input.token,
  );
  if (!parentCommit.ok || !parentCommit.data?.tree?.sha) {
    return {
      ok: false,
      dryRun: false,
      owner,
      repo,
      branch,
      baseBranch,
      commitMessage,
      filesCount: files.length,
      binaryCount,
      totalBytes,
      dirCounts,
      skippedFiles,
      treeBlake3,
      filesPreview,
      error: `Ошибка чтения родительского коммита (HTTP ${parentCommit.status}).`,
    };
  }

  // 2. Upload binary blobs via Git Data API (/git/blobs) so PNG/ZIP/OMNIMOD/GGUF push cleanly
  const blobShaByPath = new Map<string, string>();
  for (const f of files) {
    if (f.encoding !== 'base64') continue;
    const blobRes = await githubApiJson<{ sha: string }>(
      `/repos/${repoEnc}/git/blobs`,
      input.token,
      {
        method: 'POST',
        body: JSON.stringify({
          content: f.content,
          encoding: 'base64',
        }),
      },
    );
    if (!blobRes.ok || !blobRes.data?.sha) {
      return {
        ok: false,
        dryRun: false,
        owner,
        repo,
        branch,
        baseBranch,
        commitMessage,
        filesCount: files.length,
        binaryCount,
        totalBytes,
        dirCounts,
        skippedFiles,
        treeBlake3,
        filesPreview,
        error: `Ошибка загрузки бинарного blob "${f.relPath}" (HTTP ${blobRes.status}): ${blobRes.errorText || ''}`,
      };
    }
    blobShaByPath.set(f.relPath, blobRes.data.sha);
  }

  // 3. Create chained Git trees in batches so all 330+ files commit cleanly without hitting request size caps
  let currentTreeSha = parentCommit.data.tree.sha;
  const CHUNK_SIZE = 75;
  for (let i = 0; i < files.length; i += CHUNK_SIZE) {
    const treeEntries = files.slice(i, i + CHUNK_SIZE).map((f) => {
      if (f.encoding === 'base64') {
        return {
          path: f.relPath,
          mode: '100644' as const,
          type: 'blob' as const,
          sha: blobShaByPath.get(f.relPath)!,
        };
      }
      return {
        path: f.relPath,
        mode: '100644' as const,
        type: 'blob' as const,
        content: f.content,
      };
    });

    const treeRes = await githubApiJson<{ sha: string }>(
      `/repos/${repoEnc}/git/trees`,
      input.token,
      {
        method: 'POST',
        body: JSON.stringify({
          base_tree: currentTreeSha,
          tree: treeEntries,
        }),
      },
    );
    if (!treeRes.ok || !treeRes.data?.sha) {
      return {
        ok: false,
        dryRun: false,
        owner,
        repo,
        branch,
        baseBranch,
        commitMessage,
        filesCount: files.length,
        binaryCount,
        totalBytes,
        dirCounts,
        skippedFiles,
        treeBlake3,
        filesPreview,
        error: `Ошибка создания дерева Git (HTTP ${treeRes.status}): ${treeRes.errorText || ''}`,
      };
    }
    currentTreeSha = treeRes.data.sha;
  }

  // 4. Create commit
  const commitRes = await githubApiJson<{ sha: string }>(
    `/repos/${repoEnc}/git/commits`,
    input.token,
    {
      method: 'POST',
      body: JSON.stringify({
        message: commitMessage,
        tree: currentTreeSha,
        parents: [parentSha],
      }),
    },
  );
  if (!commitRes.ok || !commitRes.data?.sha) {
    return {
      ok: false,
      dryRun: false,
      owner,
      repo,
      branch,
      baseBranch,
      commitMessage,
      filesCount: files.length,
      binaryCount,
      totalBytes,
      dirCounts,
      skippedFiles,
      treeBlake3,
      filesPreview,
      error: `Ошибка создания коммита (HTTP ${commitRes.status}): ${commitRes.errorText || ''}`,
    };
  }

  // 5. Create or update branch ref
  if (branchExists) {
    const upd = await githubApiJson<{ ref: string }>(
      `/repos/${repoEnc}/git/refs/heads/${encodeURIComponent(branch)}`,
      input.token,
      {
        method: 'PATCH',
        body: JSON.stringify({ sha: commitRes.data.sha, force: false }),
      },
    );
    if (!upd.ok) {
      return {
        ok: false,
        dryRun: false,
        owner,
        repo,
        branch,
        baseBranch,
        commitMessage,
        filesCount: files.length,
        binaryCount,
        totalBytes,
        dirCounts,
        skippedFiles,
        treeBlake3,
        filesPreview,
        error: `Не удалось обновить ветку "${branch}" (HTTP ${upd.status}).`,
      };
    }
  } else {
    const crt = await githubApiJson<{ ref: string }>(
      `/repos/${repoEnc}/git/refs`,
      input.token,
      {
        method: 'POST',
        body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commitRes.data.sha }),
      },
    );
    if (!crt.ok) {
      return {
        ok: false,
        dryRun: false,
        owner,
        repo,
        branch,
        baseBranch,
        commitMessage,
        filesCount: files.length,
        binaryCount,
        totalBytes,
        dirCounts,
        skippedFiles,
        treeBlake3,
        filesPreview,
        error: `Не удалось создать ветку "${branch}" (HTTP ${crt.status}).`,
      };
    }
  }

  return {
    ok: true,
    dryRun: false,
    owner,
    repo,
    branch,
    baseBranch,
    commitMessage,
    filesCount: files.length,
    binaryCount,
    totalBytes,
    dirCounts,
    skippedFiles,
    treeBlake3,
    filesPreview,
    commitSha: commitRes.data.sha,
    createdNewBranch: !branchExists,
    branchUrl: `https://github.com/${owner}/${repo}/tree/${encodeURIComponent(branch)}`,
    compareUrl: `https://github.com/${owner}/${repo}/compare/${encodeURIComponent(baseBranch)}...${encodeURIComponent(branch)}`,
  };
}
