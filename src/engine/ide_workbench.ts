import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { blake3Hex, evaluateDestructiveCommand } from './core_engine';
import {
  batReadFile,
  deltaUnifiedDiff,
  fdFindFiles,
  gitleaksScanWorkspace,
  rgSearchWorkspace,
} from './native_toolkit';
import { resolveSafeWorkspacePath } from './workspace_inspector';
import { sanitizeGitCommitMessage } from './agent_edit_helpers';

const execFileAsync = promisify(execFile);

export interface IdeTreeNode {
  name: string;
  path: string;
  type: 'dir' | 'file';
  bytes?: number;
  ext?: string;
  children?: IdeTreeNode[];
}

export interface IdeFileDocument {
  path: string;
  content: string;
  bytes: number;
  lines: number;
  blake3: string;
  mtime: string;
  language: string;
}

export interface IdeBackupRecord {
  backupId: string;
  path: string;
  previousBlake3: string;
  nextBlake3: string;
  addedLines: number;
  removedLines: number;
  createdAt: string;
  bytes: number;
}

export interface IdeSaveResult {
  path: string;
  bytes: number;
  lines: number;
  blake3: string;
  backupId: string;
  addedLines: number;
  removedLines: number;
}

export interface IdeCommandResult {
  ok: boolean;
  allowed: boolean;
  command: string;
  exitCode: number;
  durationMs: number;
  stdout: string;
  stderr: string;
  verdict?: string;
  reason?: string;
}

const IDE_TOP_DIRS = ['src', 'server', 'public', 'scripts', 'skills', 'patches', 'crates', 'canonical'];
const IDE_ROOT_FILES = ['package.json', 'server.ts', 'tsconfig.json', 'vite.config.ts', 'index.html', 'Cargo.toml', 'metadata.json'];
const IDE_IGNORE_DIRS = new Set(['node_modules', '.git', 'dist', 'target', '.playwright-cli', '.omni']);
const MAX_EDITABLE_BYTES = 256 * 1024;

export function detectIdeLanguage(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.ts' || ext === '.tsx') return 'typescript';
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs' || ext === '.jsx') return 'javascript';
  if (ext === '.json') return 'json';
  if (ext === '.rs') return 'rust';
  if (ext === '.md') return 'markdown';
  if (ext === '.css') return 'css';
  if (ext === '.html') return 'html';
  if (ext === '.toml' || ext === '.yaml' || ext === '.yml') return 'config';
  if (ext === '.py') return 'python';
  return 'text';
}

export function buildWorkspaceIdeTree(workspaceRoot: string, maxDepth = 4): IdeTreeNode[] {
  const walkDir = (absDir: string, relDir: string, depth: number): IdeTreeNode[] => {
    if (depth > maxDepth) return [];
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      return [];
    }
    const nodes: IdeTreeNode[] = [];
    for (const ent of entries) {
      if (ent.name.startsWith('.env') || IDE_IGNORE_DIRS.has(ent.name)) continue;
      const childAbs = path.join(absDir, ent.name);
      const childRel = relDir ? `${relDir}/${ent.name}` : ent.name;
      if (ent.isDirectory()) {
        const children = walkDir(childAbs, childRel, depth + 1);
        if (children.length > 0 || depth <= 1) {
          nodes.push({
            name: ent.name,
            path: childRel,
            type: 'dir',
            children,
          });
        }
      } else if (ent.isFile()) {
        try {
          const st = fs.statSync(childAbs);
          nodes.push({
            name: ent.name,
            path: childRel,
            type: 'file',
            bytes: st.size,
            ext: path.extname(ent.name).toLowerCase(),
          });
        } catch {
          // skip unreadable
        }
      }
    }
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return nodes;
  };

  const rootNodes: IdeTreeNode[] = [];
  for (const dir of IDE_TOP_DIRS) {
    const abs = path.join(workspaceRoot, dir);
    if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) {
      rootNodes.push({
        name: dir,
        path: dir,
        type: 'dir',
        children: walkDir(abs, dir, 1),
      });
    }
  }
  for (const file of IDE_ROOT_FILES) {
    const abs = path.join(workspaceRoot, file);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      const st = fs.statSync(abs);
      rootNodes.push({
        name: file,
        path: file,
        type: 'file',
        bytes: st.size,
        ext: path.extname(file).toLowerCase(),
      });
    }
  }
  return rootNodes;
}

export function readIdeFile(workspaceRoot: string, relPath: string): IdeFileDocument {
  const safe = resolveSafeWorkspacePath(workspaceRoot, relPath);
  if (!fs.existsSync(safe.abs) || !fs.statSync(safe.abs).isFile()) {
    throw new Error(`Файл не найден: ${safe.rel}`);
  }
  const st = fs.statSync(safe.abs);
  if (st.size > MAX_EDITABLE_BYTES) {
    throw new Error(`Файл превышает лимит редактора (${Math.round(MAX_EDITABLE_BYTES / 1024)} КБ).`);
  }
  const content = fs.readFileSync(safe.abs, 'utf-8');
  return {
    path: safe.rel,
    content,
    bytes: Buffer.byteLength(content, 'utf-8'),
    lines: content.split('\n').length,
    blake3: blake3Hex(content).slice(0, 16),
    mtime: st.mtime.toISOString(),
    language: detectIdeLanguage(safe.rel),
  };
}

function getBackupDir(workspaceRoot: string): string {
  const dir = path.join(workspaceRoot, '.omni', 'ide-backups');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function saveIdeFileWithBackup(
  workspaceRoot: string,
  relPath: string,
  nextContent: string,
): IdeSaveResult {
  const safe = resolveSafeWorkspacePath(workspaceRoot, relPath);
  if (Buffer.byteLength(nextContent, 'utf-8') > MAX_EDITABLE_BYTES) {
    throw new Error(`Содержимое превышает лимит редактора (${Math.round(MAX_EDITABLE_BYTES / 1024)} КБ).`);
  }
  const prevContent = fs.existsSync(safe.abs) && fs.statSync(safe.abs).isFile()
    ? fs.readFileSync(safe.abs, 'utf-8')
    : '';
  const diff = deltaUnifiedDiff(prevContent, nextContent, safe.rel);
  const prevHash = blake3Hex(prevContent).slice(0, 16);
  const nextHash = blake3Hex(nextContent).slice(0, 16);

  const backupId = `ide-bak-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  const backupDir = getBackupDir(workspaceRoot);
  const backupPayload = {
    backupId,
    path: safe.rel,
    previousBlake3: prevHash,
    nextBlake3: nextHash,
    addedLines: diff.addedLines,
    removedLines: diff.removedLines,
    createdAt: new Date().toISOString(),
    bytes: Buffer.byteLength(prevContent, 'utf-8'),
    originalContent: prevContent,
  };
  fs.writeFileSync(path.join(backupDir, `${backupId}.json`), JSON.stringify(backupPayload, null, 2), 'utf-8');

  fs.mkdirSync(path.dirname(safe.abs), { recursive: true });
  fs.writeFileSync(safe.abs, nextContent, 'utf-8');

  return {
    path: safe.rel,
    bytes: Buffer.byteLength(nextContent, 'utf-8'),
    lines: nextContent.split('\n').length,
    blake3: nextHash,
    backupId,
    addedLines: diff.addedLines,
    removedLines: diff.removedLines,
  };
}

export function createIdeFile(
  workspaceRoot: string,
  relPath: string,
  initialContent = '',
): IdeFileDocument {
  const safe = resolveSafeWorkspacePath(workspaceRoot, relPath);
  if (fs.existsSync(safe.abs)) {
    throw new Error(`Файл уже существует: ${safe.rel}`);
  }
  fs.mkdirSync(path.dirname(safe.abs), { recursive: true });
  fs.writeFileSync(safe.abs, initialContent, 'utf-8');
  return readIdeFile(workspaceRoot, safe.rel);
}

export function listIdeBackups(workspaceRoot: string, filterPath?: string, limit = 20): IdeBackupRecord[] {
  const backupDir = getBackupDir(workspaceRoot);
  let files: string[];
  try {
    files = fs.readdirSync(backupDir).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  const records: IdeBackupRecord[] = [];
  for (const f of files) {
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(backupDir, f), 'utf-8')) as IdeBackupRecord;
      if (filterPath && parsed.path !== filterPath) continue;
      records.push({
        backupId: parsed.backupId,
        path: parsed.path,
        previousBlake3: parsed.previousBlake3,
        nextBlake3: parsed.nextBlake3,
        addedLines: parsed.addedLines,
        removedLines: parsed.removedLines,
        createdAt: parsed.createdAt,
        bytes: parsed.bytes,
      });
    } catch {
      // skip malformed backup file
    }
  }
  records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return records.slice(0, limit);
}

export function restoreIdeBackup(
  workspaceRoot: string,
  backupId: string,
): { path: string; blake3: string; lines: number } {
  const cleanId = backupId.replace(/[^a-zA-Z0-9_-]/g, '');
  const absBackup = path.join(getBackupDir(workspaceRoot), `${cleanId}.json`);
  if (!fs.existsSync(absBackup)) {
    throw new Error(`Резервная копия не найдена: ${cleanId}`);
  }
  const parsed = JSON.parse(fs.readFileSync(absBackup, 'utf-8')) as {
    path: string;
    originalContent: string;
  };
  const safe = resolveSafeWorkspacePath(workspaceRoot, parsed.path);
  fs.mkdirSync(path.dirname(safe.abs), { recursive: true });
  fs.writeFileSync(safe.abs, parsed.originalContent, 'utf-8');
  return {
    path: safe.rel,
    blake3: blake3Hex(parsed.originalContent).slice(0, 16),
    lines: parsed.originalContent.split('\n').length,
  };
}

export async function runIdeCommand(workspaceRoot: string, rawCommand: string): Promise<IdeCommandResult> {
  const cmd = rawCommand.trim();
  const t0 = Date.now();
  if (!cmd) {
    return {
      ok: false,
      allowed: false,
      command: cmd,
      exitCode: 1,
      durationMs: 0,
      stdout: '',
      stderr: 'Пустая команда',
    };
  }

  const dcg = evaluateDestructiveCommand(cmd);
  if (dcg.verdict !== 'ALLOW') {
    return {
      ok: false,
      allowed: false,
      command: cmd,
      exitCode: 126,
      durationMs: Date.now() - t0,
      stdout: '',
      stderr: dcg.reason,
      verdict: dcg.verdict,
      reason: dcg.reason,
    };
  }

  const tokens = cmd.split(/\s+/).filter(Boolean);
  const bin = tokens[0];

  // Built-in native fast tools (zero shell injection)
  if (bin === 'rg') {
    const pattern = tokens.slice(1).join(' ') || 'OmniAgents';
    const rg = rgSearchWorkspace(workspaceRoot, pattern, { maxMatches: 25 });
    return {
      ok: true,
      allowed: true,
      command: cmd,
      exitCode: 0,
      durationMs: Date.now() - t0,
      stdout:
        rg.matches.map((m) => `${m.file}:${m.line}: ${m.text}`).join('\n') ||
        `Совпадений по «${pattern}» не найдено (проверено ${rg.filesScanned} файлов).`,
      stderr: '',
    };
  }

  if (bin === 'fd') {
    const fd = fdFindFiles(workspaceRoot, tokens[1] || '', { maxResults: 40 });
    return {
      ok: true,
      allowed: true,
      command: cmd,
      exitCode: 0,
      durationMs: Date.now() - t0,
      stdout: fd.files.map((f) => `${f.path} (${f.bytes} Б)`).join('\n') || 'Файлы не найдены.',
      stderr: '',
    };
  }

  if (bin === 'gitleaks') {
    const gl = gitleaksScanWorkspace(workspaceRoot, tokens[1] || 'src');
    return {
      ok: true,
      allowed: true,
      command: cmd,
      exitCode: 0,
      durationMs: Date.now() - t0,
      stdout: `gitleaks-native: проверено ${gl.filesScanned} файлов · утечек: ${gl.findings.length}`,
      stderr: '',
    };
  }

  if (bin === 'bat') {
    const target = tokens[1] || 'package.json';
    const bat = batReadFile(workspaceRoot, target, 1, 60);
    return {
      ok: true,
      allowed: true,
      command: cmd,
      exitCode: 0,
      durationMs: Date.now() - t0,
      stdout: bat.numberedPreview,
      stderr: '',
    };
  }

  // Real allowlisted build/test/lint/inspect runners (parameterized execFile — zero shell)
  const ALLOWED_PRESETS: Record<string, [string, string[]]> = {
    'npm run lint': ['npm', ['run', 'lint']],
    'npm test': ['npm', ['test']],
    'npm run test': ['npm', ['test']],
    'npm run build': ['npm', ['run', 'build']],
    'npx tsc --noEmit': ['npx', ['tsc', '--noEmit']],
    'node -v': ['node', ['-v']],
    'ls -la': ['ls', ['-la']],
    'pwd': ['pwd', []],
  };

  const preset = ALLOWED_PRESETS[cmd];
  if (!preset) {
    return {
      ok: false,
      allowed: false,
      command: cmd,
      exitCode: 126,
      durationMs: Date.now() - t0,
      stdout: '',
      stderr:
        'Команда не входит в белый список IDE Runner. Доступно: npm run lint, npm test, npm run build, npx tsc --noEmit, rg <паттерн>, fd <маска>, gitleaks <путь>, bat <файл>, node -v, ls -la.',
      verdict: 'DENY_ALLOWLIST',
    };
  }

  try {
    const { stdout, stderr } = await execFileAsync(preset[0], preset[1], {
      cwd: workspaceRoot,
      timeout: 30_000,
      maxBuffer: 512 * 1024,
    });
    return {
      ok: true,
      allowed: true,
      command: cmd,
      exitCode: 0,
      durationMs: Date.now() - t0,
      stdout: String(stdout || '').trim().slice(0, 6000),
      stderr: String(stderr || '').trim().slice(0, 2000),
    };
  } catch (err) {
    const e = err as { code?: number; stdout?: string; stderr?: string; message?: string };
    return {
      ok: false,
      allowed: true,
      command: cmd,
      exitCode: typeof e.code === 'number' ? e.code : 1,
      durationMs: Date.now() - t0,
      stdout: String(e.stdout || '').trim().slice(0, 6000),
      stderr: String(e.stderr || e.message || 'Execution failed').trim().slice(0, 2500),
    };
  }
}

export {
  extractIdeSymbols,
  extractTscDiagnosticLinks as extractDiagnosticLinks,
  type IdeDiagnosticLink,
  type IdeSymbolItem,
} from '../utils/ideClientHelpers';

export interface InlineDiffLine {
  type: 'context' | 'add' | 'remove';
  oldLine: number | null;
  newLine: number | null;
  text: string;
}

export function computeInlineDiffLines(
  originalContent: string,
  draftContent: string,
): { lines: InlineDiffLine[]; added: number; removed: number } {
  const a = originalContent.split('\n');
  const b = draftContent.split('\n');

  // Trim common prefix & suffix for fast O((N+M) * changed) diffing
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;

  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA--;
    endB--;
  }

  const out: InlineDiffLine[] = [];
  let added = 0;
  let removed = 0;

  const ctxStart = Math.max(0, start - 3);
  for (let i = ctxStart; i < start; i++) {
    out.push({ type: 'context', oldLine: i + 1, newLine: i + 1, text: a[i] });
  }

  for (let i = start; i <= endA; i++) {
    out.push({ type: 'remove', oldLine: i + 1, newLine: null, text: a[i] });
    removed++;
  }
  for (let j = start; j <= endB; j++) {
    out.push({ type: 'add', oldLine: null, newLine: j + 1, text: b[j] });
    added++;
  }

  const tailLimit = Math.min(a.length - 1, endA + 3);
  for (let k = endA + 1; k <= tailLimit; k++) {
    const newIdx = endB + (k - endA);
    out.push({ type: 'context', oldLine: k + 1, newLine: newIdx + 1, text: a[k] });
  }

  return { lines: out, added, removed };
}

export interface IdeSearchHit {
  file: string;
  line: number;
  column: number;
  text: string;
}

export function searchIdeWorkspace(
  workspaceRoot: string,
  query: string,
  subDir?: string,
  maxMatches = 60,
): { query: string; filesScanned: number; matches: IdeSearchHit[] } {
  const clean = query.trim();
  if (!clean) {
    return { query: '', filesScanned: 0, matches: [] };
  }
  const rg = rgSearchWorkspace(workspaceRoot, clean, {
    subDir: subDir?.trim() || undefined,
    maxMatches: Math.min(Math.max(maxMatches, 1), 150),
  });
  return {
    query: clean,
    filesScanned: rg.filesScanned,
    matches: rg.matches.map((m) => ({
      file: m.file,
      line: m.line,
      column: m.column,
      text: m.text,
    })),
  };
}

export interface IdeReplaceOptions {
  subDir?: string;
  isRegex?: boolean;
  caseSensitive?: boolean;
  dryRun?: boolean;
  maxFiles?: number;
}

export interface IdeReplaceMatchItem {
  file: string;
  count: number;
}

export interface IdeReplaceResult {
  query: string;
  replacement: string;
  filesScanned: number;
  filesChanged: string[];
  replacementsCount: number;
  dryRun: boolean;
  backupsCreated: string[];
  matchesPerFile: IdeReplaceMatchItem[];
}

export function replaceWorkspaceText(
  workspaceRoot: string,
  query: string,
  replacement: string,
  options: IdeReplaceOptions = {},
): IdeReplaceResult {
  const cleanQuery = query.trim();
  if (!cleanQuery) {
    return {
      query: '',
      replacement,
      filesScanned: 0,
      filesChanged: [],
      replacementsCount: 0,
      dryRun: Boolean(options.dryRun),
      backupsCreated: [],
      matchesPerFile: [],
    };
  }

  let regex: RegExp;
  try {
    if (options.isRegex) {
      regex = new RegExp(cleanQuery, options.caseSensitive ? 'g' : 'gi');
    } else {
      const escaped = cleanQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      regex = new RegExp(escaped, options.caseSensitive ? 'g' : 'gi');
    }
  } catch {
    const escaped = cleanQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    regex = new RegExp(escaped, options.caseSensitive ? 'g' : 'gi');
  }

  let candidateFiles: string[] = [];
  let filesScanned = 0;

  if (options.isRegex) {
    const baseDir = options.subDir?.trim()
      ? resolveSafeWorkspacePath(workspaceRoot, options.subDir.trim()).abs
      : workspaceRoot;
    const maxFiles = Math.min(Math.max(options.maxFiles ?? 500, 1), 1500);
    const skipDirs = new Set(['node_modules', '.git', 'dist', '.omni', 'target', 'archive', '.next']);
    const allowedExt = /\.(ts|tsx|js|jsx|mjs|cjs|json|md|rs|toml|yml|yaml|css|html|sh|ps1|py|txt)$/i;

    const walk = (dir: string) => {
      if (filesScanned >= maxFiles || !fs.existsSync(dir)) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (filesScanned >= maxFiles) break;
        if (entry.isDirectory()) {
          if (skipDirs.has(entry.name)) continue;
          walk(path.join(dir, entry.name));
        } else if (entry.isFile() && allowedExt.test(entry.name)) {
          const abs = path.join(dir, entry.name);
          const rel = path.relative(workspaceRoot, abs).replace(/\\/g, '/');
          candidateFiles.push(rel);
          filesScanned++;
        }
      }
    };
    walk(baseDir);
  } else {
    const searchRes = searchIdeWorkspace(workspaceRoot, cleanQuery, options.subDir, 150);
    candidateFiles = Array.from(new Set(searchRes.matches.map((m) => m.file)));
    filesScanned = searchRes.filesScanned;
  }

  const filesChanged: string[] = [];
  const backupsCreated: string[] = [];
  const matchesPerFile: IdeReplaceMatchItem[] = [];
  let totalReplacements = 0;

  for (const relPath of candidateFiles) {
    try {
      const safe = resolveSafeWorkspacePath(workspaceRoot, relPath);
      if (!fs.existsSync(safe.abs)) continue;
      const stat = fs.statSync(safe.abs);
      if (!stat.isFile() || stat.size > MAX_EDITABLE_BYTES) continue;
      const original = fs.readFileSync(safe.abs, 'utf-8');
      regex.lastIndex = 0;
      const matches = original.match(regex);
      if (!matches || matches.length === 0) continue;

      const count = matches.length;
      totalReplacements += count;
      matchesPerFile.push({ file: safe.rel, count });
      filesChanged.push(safe.rel);

      if (!options.dryRun) {
        regex.lastIndex = 0;
        const nextContent = original.replace(regex, replacement);
        const writeRes = saveIdeFileWithBackup(workspaceRoot, safe.rel, nextContent);
        if (writeRes.backupId) {
          backupsCreated.push(writeRes.backupId);
        }
      }
    } catch {
      // skip protected or unreadable files
    }
  }

  return {
    query: cleanQuery,
    replacement,
    filesScanned,
    filesChanged,
    replacementsCount: totalReplacements,
    dryRun: Boolean(options.dryRun),
    backupsCreated,
    matchesPerFile,
  };
}

export interface IdeGitFileChange {
  status: string;
  path: string;
  staged: boolean;
  unstaged: boolean;
}

export interface IdeGitCommit {
  hash: string;
  message: string;
  when: string;
}

export interface IdeGitStatusResult {
  available: boolean;
  branch: string;
  clean: boolean;
  stagedCount: number;
  changedFiles: IdeGitFileChange[];
  recentCommits: IdeGitCommit[];
  error?: string;
}

export async function getIdeGitStatus(workspaceRoot: string): Promise<IdeGitStatusResult> {
  try {
    const [branchOut, statusOut, logOut] = await Promise.all([
      execFileAsync('git', ['branch', '--show-current'], { cwd: workspaceRoot, timeout: 6000 })
        .then((r) => String(r.stdout || '').trim())
        .catch(() => 'HEAD'),
      execFileAsync('git', ['status', '--porcelain'], { cwd: workspaceRoot, timeout: 6000 })
        .then((r) => String(r.stdout || ''))
        .catch(() => ''),
      execFileAsync('git', ['log', '-n', '8', '--pretty=format:%h\t%s\t%cr'], { cwd: workspaceRoot, timeout: 6000 })
        .then((r) => String(r.stdout || ''))
        .catch(() => ''),
    ]);

    const changedFiles: IdeGitFileChange[] = statusOut
      .split('\n')
      .map((line) => line.replace(/\r$/, ''))
      .filter((line) => line.length >= 4)
      .map((line) => {
        const indexChar = line[0] || ' ';
        const workChar = line[1] || ' ';
        const rawPath = line.slice(3).trim().replace(/^"(.*)"$/, '$1');
        const untracked = indexChar === '?' && workChar === '?';
        return {
          status: line.slice(0, 2).trim() || 'M',
          path: rawPath,
          staged: !untracked && indexChar !== ' ',
          unstaged: untracked || workChar !== ' ',
        };
      })
      .filter((item) => !item.path.startsWith('.omni/') && !item.path.startsWith('.playwright-cli/'));

    const recentCommits: IdeGitCommit[] = logOut
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [hash, message, when] = line.split('\t');
        return { hash: hash || '', message: message || '', when: when || '' };
      })
      .filter((c) => c.hash);

    return {
      available: true,
      branch: branchOut || 'main',
      clean: changedFiles.length === 0,
      stagedCount: changedFiles.filter((f) => f.staged).length,
      changedFiles: changedFiles.slice(0, 60),
      recentCommits,
    };
  } catch (err) {
    return {
      available: false,
      branch: 'n/a',
      clean: true,
      stagedCount: 0,
      changedFiles: [],
      recentCommits: [],
      error: (err as Error).message,
    };
  }
}

export async function stageIdeGitFiles(
  workspaceRoot: string,
  relPaths?: string[],
): Promise<{ stagedPaths: string[] }> {
  const safePaths: string[] = [];
  if (Array.isArray(relPaths) && relPaths.length > 0) {
    for (const rp of relPaths) {
      const safe = resolveSafeWorkspacePath(workspaceRoot, String(rp || '').trim());
      if (safe.rel.startsWith('.omni/') || safe.rel.startsWith('.playwright-cli/')) {
        throw new Error(`Служебный путь ${safe.rel} нельзя индексировать.`);
      }
      safePaths.push(safe.rel);
    }
    await execFileAsync('git', ['add', '--', ...safePaths], { cwd: workspaceRoot, timeout: 8000 });
  } else {
    await execFileAsync('git', ['add', '-A', '--', '.', ':!.omni', ':!.playwright-cli'], {
      cwd: workspaceRoot,
      timeout: 8000,
    });
  }
  return { stagedPaths: safePaths };
}

export async function unstageIdeGitFiles(
  workspaceRoot: string,
  relPaths?: string[],
): Promise<{ unstagedPaths: string[] }> {
  const safePaths: string[] = [];
  if (Array.isArray(relPaths) && relPaths.length > 0) {
    for (const rp of relPaths) {
      const safe = resolveSafeWorkspacePath(workspaceRoot, String(rp || '').trim());
      safePaths.push(safe.rel);
    }
    await execFileAsync('git', ['reset', 'HEAD', '--', ...safePaths], { cwd: workspaceRoot, timeout: 8000 });
  } else {
    await execFileAsync('git', ['reset', 'HEAD'], { cwd: workspaceRoot, timeout: 8000 });
  }
  return { unstagedPaths: safePaths };
}

export async function commitIdeGitChanges(
  workspaceRoot: string,
  rawMessage: string,
): Promise<{ ok: boolean; hash: string; message: string; summary: string }> {
  const check = sanitizeGitCommitMessage(rawMessage);
  if (!check.ok) {
    throw new Error(check.error || 'Некорректное сообщение коммита.');
  }
  const { stdout } = await execFileAsync('git', ['commit', '-m', check.message], {
    cwd: workspaceRoot,
    timeout: 12000,
  });
  const hashOut = await execFileAsync('git', ['rev-parse', '--short', 'HEAD'], {
    cwd: workspaceRoot,
    timeout: 5000,
  })
    .then((r) => String(r.stdout || '').trim())
    .catch(() => '');
  return {
    ok: true,
    hash: hashOut,
    message: check.message,
    summary: String(stdout || '').trim().slice(0, 600),
  };
}

export async function getIdeGitDiff(workspaceRoot: string, relPath?: string, staged = false): Promise<{ path: string; diff: string }> {
  const args = ['diff', '--no-color', '--unified=3'];
  if (staged) args.push('--cached');
  let label = staged ? 'staged' : 'workspace';
  if (relPath && relPath.trim()) {
    const safe = resolveSafeWorkspacePath(workspaceRoot, relPath);
    args.push('--', safe.rel);
    label = staged ? `${safe.rel} (staged)` : safe.rel;
  }
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd: workspaceRoot,
      timeout: 8000,
      maxBuffer: 512 * 1024,
    });
    const text = String(stdout || '').trim();
    return {
      path: label,
      diff: text ? text.slice(0, 12000) : `Нет незакоммиченных diff-изменений для ${label}.`,
    };
  } catch (err) {
    const rawMsg = (err as Error).message || '';
    if (/not a git repository/i.test(rawMsg)) {
      return {
        path: label,
        diff: 'Git-репозиторий не инициализирован в рабочей папке — незафиксированных изменений нет.',
      };
    }
    return {
      path: label,
      diff: `Не удалось получить git diff: ${rawMsg.split('\n')[0]}`,
    };
  }
}

const PROTECTED_IDE_FILES = new Set([
  'package.json',
  'package-lock.json',
  'server.ts',
  'tsconfig.json',
  'vite.config.ts',
  'index.html',
  'metadata.json',
  'src/App.tsx',
  'src/main.tsx',
]);

export function deleteIdeFileWithBackup(
  workspaceRoot: string,
  relPath: string,
): { path: string; backupId: string; previousBlake3: string } {
  const safe = resolveSafeWorkspacePath(workspaceRoot, relPath);
  if (PROTECTED_IDE_FILES.has(safe.rel)) {
    throw new Error(`Системный файл ${safe.rel} защищён от удаления.`);
  }
  if (!fs.existsSync(safe.abs) || !fs.statSync(safe.abs).isFile()) {
    throw new Error(`Файл не найден: ${safe.rel}`);
  }
  const prevContent = fs.readFileSync(safe.abs, 'utf-8');
  const prevHash = blake3Hex(prevContent).slice(0, 16);
  const backupId = `ide-del-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  const backupDir = getBackupDir(workspaceRoot);
  fs.writeFileSync(
    path.join(backupDir, `${backupId}.json`),
    JSON.stringify(
      {
        backupId,
        path: safe.rel,
        previousBlake3: prevHash,
        nextBlake3: 'deleted',
        addedLines: 0,
        removedLines: prevContent.split('\n').length,
        createdAt: new Date().toISOString(),
        bytes: Buffer.byteLength(prevContent, 'utf-8'),
        originalContent: prevContent,
      },
      null,
      2,
    ),
    'utf-8',
  );
  fs.unlinkSync(safe.abs);
  return {
    path: safe.rel,
    backupId,
    previousBlake3: prevHash,
  };
}

export interface IdeGitBranchesResult {
  current: string;
  branches: string[];
}

export function sanitizeGitBranchName(name: string): { ok: boolean; branch: string; error?: string } {
  const trimmed = name.trim();
  if (!trimmed) {
    return { ok: false, branch: '', error: 'Имя ветки не может быть пустым.' };
  }
  if (!/^[a-zA-Z0-9_\-\./]+$/.test(trimmed)) {
    return { ok: false, branch: '', error: 'Имя ветки содержит недопустимые символы.' };
  }
  if (trimmed.startsWith('/') || trimmed.endsWith('/') || trimmed.includes('..') || trimmed.includes('@{')) {
    return { ok: false, branch: '', error: 'Некорректная структура имени ветки.' };
  }
  return { ok: true, branch: trimmed.slice(0, 100) };
}

export async function listIdeGitBranches(workspaceRoot: string): Promise<IdeGitBranchesResult> {
  try {
    const { stdout } = await execFileAsync('git', ['branch', '--list'], {
      cwd: workspaceRoot,
      timeout: 6000,
    });
    const lines = String(stdout || '').split('\n').map((l) => l.trim()).filter(Boolean);
    let current = 'main';
    const branches: string[] = [];
    for (const line of lines) {
      if (line.startsWith('* ')) {
        const b = line.slice(2).trim();
        current = b;
        branches.push(b);
      } else {
        branches.push(line.trim());
      }
    }
    return { current, branches: branches.length > 0 ? branches : [current] };
  } catch {
    return { current: 'main', branches: ['main'] };
  }
}

export async function checkoutIdeGitBranch(
  workspaceRoot: string,
  rawBranchName: string,
  createNew = false,
): Promise<{ ok: boolean; branch: string; output: string }> {
  const check = sanitizeGitBranchName(rawBranchName);
  if (!check.ok) {
    throw new Error(check.error || 'Некорректное имя ветки.');
  }
  const args = createNew
    ? ['checkout', '-b', check.branch]
    : ['checkout', check.branch];
  const { stdout, stderr } = await execFileAsync('git', args, {
    cwd: workspaceRoot,
    timeout: 10000,
  });
  return {
    ok: true,
    branch: check.branch,
    output: String(stdout || stderr || '').trim(),
  };
}

export async function getIdeGitCommitDiff(
  workspaceRoot: string,
  commitHash: string,
): Promise<{ ok: boolean; hash: string; message: string; author: string; date: string; diff: string }> {
  const cleanHash = commitHash.trim();
  if (!/^[0-9a-fA-F]{4,40}$/.test(cleanHash)) {
    throw new Error('Некорректный хэш коммита.');
  }
  const metaOut = await execFileAsync('git', ['log', '-1', '--pretty=format:%h\t%s\t%an\t%cr', cleanHash], {
    cwd: workspaceRoot,
    timeout: 6000,
  })
    .then((r) => String(r.stdout || ''))
    .catch(() => `${cleanHash}\tКоммит\tАвтор\tнедавно`);
  const [shortHash, message, author, date] = metaOut.split('\t');

  let diffText = '';
  try {
    const res = await execFileAsync('git', ['show', '--no-color', '--unified=3', cleanHash], {
      cwd: workspaceRoot,
      timeout: 10000,
      maxBuffer: 4 * 1024 * 1024,
    });
    diffText = String(res.stdout || '').slice(0, 24000);
  } catch (err) {
    try {
      const statRes = await execFileAsync('git', ['show', '--stat', cleanHash], {
        cwd: workspaceRoot,
        timeout: 6000,
        maxBuffer: 512 * 1024,
      });
      diffText = `[Масштабный коммит — отображается сводка файлов]:\n${String(statRes.stdout || '').slice(0, 16000)}`;
    } catch {
      diffText = `Не удалось прочитать diff коммита: ${(err as Error).message}`;
    }
  }

  return {
    ok: true,
    hash: shortHash || cleanHash,
    message: message || '',
    author: author || '',
    date: date || '',
    diff: diffText,
  };
}

export async function runWorkspaceTypecheck(
  workspaceRoot: string,
): Promise<{ ok: boolean; errorsCount: number; diagnostics: string[]; summary: string }> {
  try {
    await execFileAsync('npx', ['tsc', '--noEmit'], {
      cwd: workspaceRoot,
      timeout: 25000,
      maxBuffer: 512 * 1024,
    });
    return {
      ok: true,
      errorsCount: 0,
      diagnostics: [],
      summary: 'TypeScript: 0 ошибок компиляции (чистая проверка).',
    };
  } catch (err) {
    const errorWithOutput = err as { stdout?: string; stderr?: string; code?: number };
    const rawOut = String(errorWithOutput.stdout || errorWithOutput.stderr || (err as Error).message);
    const diagLines = rawOut
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.includes('error TS') || /:\d+:\d+/.test(l));
    return {
      ok: false,
      errorsCount: diagLines.length || 1,
      diagnostics: diagLines.slice(0, 30),
      summary: diagLines.length > 0 ? `TypeScript: найдено ${diagLines.length} ошибок.` : `TypeScript ошибка: ${rawOut.slice(0, 300)}`,
    };
  }
}

export async function runWorkspaceTests(
  workspaceRoot: string,
  testPath?: string,
): Promise<{ ok: boolean; exitCode: number; summary: string; stdout: string; stderr: string }> {
  const args = testPath && testPath.trim()
    ? ['tsx', '--test', testPath.trim()]
    : ['tsx', '--test', 'src/engine/omni_engines.test.ts'];
  try {
    const { stdout, stderr } = await execFileAsync('npx', ['--yes', ...args], {
      cwd: workspaceRoot,
      timeout: 30000,
      maxBuffer: 512 * 1024,
    });
    const outStr = String(stdout || '');
    const passMatch = outStr.match(/# pass (\d+)/);
    const failMatch = outStr.match(/# fail (\d+)/);
    const passCount = passMatch ? Number(passMatch[1]) : 0;
    const failCount = failMatch ? Number(failMatch[1]) : 0;
    return {
      ok: true,
      exitCode: 0,
      summary: `Тесты успешно пройдены: ${passCount} pass, ${failCount} fail.`,
      stdout: outStr.slice(-4000),
      stderr: String(stderr || '').slice(0, 1000),
    };
  } catch (err) {
    const errorWithOutput = err as { stdout?: string; stderr?: string; code?: number };
    const outStr = String(errorWithOutput.stdout || '');
    const errStr = String(errorWithOutput.stderr || (err as Error).message);
    return {
      ok: false,
      exitCode: errorWithOutput.code ?? 1,
      summary: `Ошибка выполнения тестов (exit code ${errorWithOutput.code ?? 1}).`,
      stdout: outStr.slice(-4000),
      stderr: errStr.slice(0, 2000),
    };
  }
}


