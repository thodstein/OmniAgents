import fs from 'node:fs';
import path from 'node:path';
import { blake3Hex } from './core_engine';
import { sanitizeSecrets } from './distill_slides_science';

export interface WorkspaceTreeEntry {
  relPath: string;
  name: string;
  kind: 'dir' | 'file';
  bytes: number;
  mtime: string;
  ext: string;
}

export interface WorkspaceBrowseResult {
  rootScope: string;
  currentRel: string;
  parentRel: string | null;
  entries: WorkspaceTreeEntry[];
  totalFiles: number;
  totalDirs: number;
}

export interface WorkspaceFileReadResult {
  relPath: string;
  name: string;
  ext: string;
  bytes: number;
  lines: number;
  blake3: string;
  mtime: string;
  truncated: boolean;
  content: string;
}

export interface SkillDiskFileBundle {
  skillId: string;
  dirRel: string;
  existsOnDisk: boolean;
  skillMdRel: string;
  skillMdContent: string;
  skillMdBytes: number;
  skillMdTokensEst: number;
  compactMdRel: string;
  compactMdContent: string;
  compactMdBytes: number;
  compactMdTokensEst: number;
  antigravityLimitBytes: number;
  withinByteBudget: boolean;
  blake3: string;
  backups: Array<{ filename: string; bytes: number; mtime: string }>;
}

export interface SkillSaveResult {
  ok: boolean;
  skillId: string;
  writtenPaths: string[];
  backupPath: string | null;
  redactedSecrets: number;
  blake3: string;
  skillMdBytes: number;
  compactMdBytes: number;
  withinByteBudget: boolean;
}

export interface WorkspaceAutoSenseReport {
  scannedAt: string;
  workspaceName: string;
  hasRustWorkspace: boolean;
  hasNodeWorkspace: boolean;
  counts: {
    tsFiles: number;
    rustFiles: number;
    skillDirs: number;
    patchFiles: number;
    omniArtifacts: number;
  };
  detectedStacks: string[];
  recommendedProfile: 'balanced_standard' | 'ultra_fast_local' | 'max_security_airgap' | 'deep_research_audit';
  suggestedTasks: Array<{
    id: string;
    title: string;
    reason: string;
    prompt: string;
    profile: 'balanced_standard' | 'ultra_fast_local' | 'max_security_airgap' | 'deep_research_audit';
    coder: string;
  }>;
}

const ALLOWED_TOP_SCOPES = new Set(['.omni', 'skills', 'patches', 'src', 'server', 'public', 'crates', 'canonical', 'distill', 'scripts', 'sidecar']);
const BLOCKED_BASENAMES = new Set(['.env', '.env.local', '.env.production', 'id_rsa', 'id_ed25519']);
const BLOCKED_DIR_NAMES = new Set(['node_modules', '.git', 'target', 'dist', '.playwright-cli']);
const ANTIGRAVITY_BYTE_LIMIT = 24 * 1024;

function normalizeRel(raw: string): string {
  return raw.replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
}

export function resolveSafeWorkspacePath(workspaceRoot: string, relPath: string): { abs: string; rel: string } {
  const cleanRel = normalizeRel(relPath || '.omni');
  if (!cleanRel || cleanRel === '.') {
    return { abs: path.resolve(workspaceRoot), rel: '' };
  }
  if (cleanRel.includes('..')) {
    throw new Error('Недопустимый путь: переходы ".." запрещены.');
  }
  const topSegment = cleanRel.split('/')[0];
  if (
    !ALLOWED_TOP_SCOPES.has(topSegment) &&
    !['package.json', 'Cargo.toml', 'server.ts', 'README.md', 'tsconfig.json', 'vite.config.ts', 'index.html', 'metadata.json'].includes(cleanRel)
  ) {
    throw new Error(`Доступ ограничен рабочими разделами: ${Array.from(ALLOWED_TOP_SCOPES).join(', ')}.`);
  }
  const baseName = path.basename(cleanRel).toLowerCase();
  if (BLOCKED_BASENAMES.has(baseName) || baseName.endsWith('.pem') || baseName.endsWith('.key')) {
    throw new Error('Чтение секретных файлов (.env / .key / .pem) заблокировано политикой PrivacyGate.');
  }
  const absRoot = path.resolve(workspaceRoot);
  const absTarget = path.resolve(absRoot, cleanRel);
  if (absTarget !== absRoot && !absTarget.startsWith(absRoot + path.sep)) {
    throw new Error('Путь выходит за пределы корня рабочего пространства.');
  }
  return { abs: absTarget, rel: cleanRel };
}

export function browseWorkspaceDirectory(workspaceRoot: string, relDir = '.omni'): WorkspaceBrowseResult {
  const clean = normalizeRel(relDir);
  if (!clean || clean === '.') {
    const entries: WorkspaceTreeEntry[] = [];
    for (const scope of Array.from(ALLOWED_TOP_SCOPES)) {
      const abs = path.join(workspaceRoot, scope);
      if (fs.existsSync(abs)) {
        const st = fs.statSync(abs);
        entries.push({
          relPath: scope,
          name: scope,
          kind: st.isDirectory() ? 'dir' : 'file',
          bytes: st.isDirectory() ? 0 : st.size,
          mtime: st.mtime.toISOString(),
          ext: '',
        });
      }
    }
    return {
      rootScope: 'workspace',
      currentRel: '.',
      parentRel: null,
      entries,
      totalFiles: entries.filter((e) => e.kind === 'file').length,
      totalDirs: entries.filter((e) => e.kind === 'dir').length,
    };
  }

  const { abs, rel } = resolveSafeWorkspacePath(workspaceRoot, clean);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) {
    throw new Error(`Каталог "${rel}" не найден на диске.`);
  }

  const rawEntries = fs.readdirSync(abs, { withFileTypes: true });
  const entries: WorkspaceTreeEntry[] = [];
  for (const dirent of rawEntries) {
    if (BLOCKED_DIR_NAMES.has(dirent.name) || BLOCKED_BASENAMES.has(dirent.name.toLowerCase())) continue;
    const childRel = `${rel}/${dirent.name}`;
    const childAbs = path.join(abs, dirent.name);
    try {
      const st = fs.statSync(childAbs);
      entries.push({
        relPath: childRel,
        name: dirent.name,
        kind: dirent.isDirectory() ? 'dir' : 'file',
        bytes: dirent.isDirectory() ? 0 : st.size,
        mtime: st.mtime.toISOString(),
        ext: dirent.isDirectory() ? '' : path.extname(dirent.name).toLowerCase(),
      });
    } catch {
      // skip unreadable fs entry
    }
  }

  entries.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const parts = rel.split('/');
  const parentRel = parts.length > 1 ? parts.slice(0, -1).join('/') : '.';

  return {
    rootScope: parts[0],
    currentRel: rel,
    parentRel,
    entries: entries.slice(0, 250),
    totalFiles: entries.filter((e) => e.kind === 'file').length,
    totalDirs: entries.filter((e) => e.kind === 'dir').length,
  };
}

export function readSafeWorkspaceFile(workspaceRoot: string, relPath: string, maxChars = 64000): WorkspaceFileReadResult {
  const { abs, rel } = resolveSafeWorkspacePath(workspaceRoot, relPath);
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
    throw new Error(`Файл "${rel}" не найден.`);
  }
  const st = fs.statSync(abs);
  const rawBuf = fs.readFileSync(abs);
  const blake3 = blake3Hex(rawBuf);
  const ext = path.extname(rel).toLowerCase();
  const isBinary = ['.gz', '.zip', '.zst', '.png', '.jpg', '.webp', '.pdf', '.gguf', '.pptx', '.glb', '.mp4'].includes(ext);

  let content: string;
  let truncated = false;
  if (isBinary) {
    content = `[Бинарный артефакт ${ext.toUpperCase()} · ${st.size} байт · BLAKE3: ${blake3}]\nСкачайте файл кнопкой «Скачать» для локального просмотра.`;
  } else {
    const rawStr = rawBuf.toString('utf8');
    const sanitized = sanitizeSecrets(rawStr).sanitized;
    if (sanitized.length > maxChars) {
      content = `${sanitized.slice(0, maxChars)}\n\n... [обрезано до ${maxChars} символов из ${sanitized.length}]`;
      truncated = true;
    } else {
      content = sanitized;
    }
  }

  return {
    relPath: rel,
    name: path.basename(rel),
    ext,
    bytes: st.size,
    lines: isBinary ? 0 : content.split('\n').length,
    blake3,
    mtime: st.mtime.toISOString(),
    truncated,
    content,
  };
}

function sanitizeSkillId(raw: string): string {
  const clean = raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
  if (!clean || clean.length < 2 || clean.length > 64) {
    throw new Error('Некорректный ID навыка (допустимы a-z, 0-9, -, _).');
  }
  return clean;
}

function resolveSkillDirectory(workspaceRoot: string, rawSkillId: string): {
  skillId: string;
  dirName: string;
  dirRel: string;
  dirAbs: string;
  existsOnDisk: boolean;
} {
  const skillId = sanitizeSkillId(rawSkillId);
  const skillsRoot = path.resolve(workspaceRoot, 'skills');
  let dirName = skillId;
  const exactAbs = path.resolve(skillsRoot, skillId);
  if (!fs.existsSync(exactAbs) && fs.existsSync(skillsRoot)) {
    const entries = fs.readdirSync(skillsRoot, { withFileTypes: true });
    const suffixPattern = `-${skillId}`;
    const matched = entries.find(
      (ent) =>
        ent.isDirectory() &&
        ent.name.toLowerCase().endsWith(suffixPattern) &&
        /^\d+-/.test(ent.name),
    );
    if (matched) {
      dirName = matched.name;
    }
  }
  const dirAbs = path.resolve(skillsRoot, dirName);
  if (!dirAbs.startsWith(skillsRoot + path.sep)) {
    throw new Error('Недопустимый каталог навыка.');
  }
  return {
    skillId,
    dirName,
    dirRel: `skills/${dirName}`,
    dirAbs,
    existsOnDisk: fs.existsSync(dirAbs),
  };
}

export function readSkillFilesFromDisk(workspaceRoot: string, rawSkillId: string): SkillDiskFileBundle {
  const resolved = resolveSkillDirectory(workspaceRoot, rawSkillId);
  const { skillId, dirName, dirRel, dirAbs, existsOnDisk } = resolved;

  const skillMdAbs = path.join(dirAbs, 'SKILL.md');
  const compactMdAbs = path.join(dirAbs, 'compact.md');

  const skillMdContent = fs.existsSync(skillMdAbs)
    ? fs.readFileSync(skillMdAbs, 'utf8')
    : `# ${skillId}\n\nИнструкция навыка ещё не записана на диск. Нажмите «Сохранить на диск», чтобы создать SKILL.md.`;
  const compactMdContent = fs.existsSync(compactMdAbs)
    ? fs.readFileSync(compactMdAbs, 'utf8')
    : `# ${skillId} (compact <= 1200 tok)\nКомпактная версия для локального контура Tier 0/1.`;

  const skillMdBytes = Buffer.byteLength(skillMdContent, 'utf8');
  const compactMdBytes = Buffer.byteLength(compactMdContent, 'utf8');
  const blake3 = blake3Hex(`${skillMdContent}\n---\n${compactMdContent}`);

  const backupDir = path.join(workspaceRoot, '.omni', 'skill-backups');
  const backups: Array<{ filename: string; bytes: number; mtime: string }> = [];
  if (fs.existsSync(backupDir)) {
    for (const f of fs.readdirSync(backupDir)) {
      if ((f.startsWith(`${dirName}-`) || f.startsWith(`${skillId}-`)) && f.endsWith('.md')) {
        const st = fs.statSync(path.join(backupDir, f));
        backups.push({ filename: f, bytes: st.size, mtime: st.mtime.toISOString() });
      }
    }
    backups.sort((a, b) => b.mtime.localeCompare(a.mtime));
  }

  return {
    skillId,
    dirRel,
    existsOnDisk,
    skillMdRel: `${dirRel}/SKILL.md`,
    skillMdContent,
    skillMdBytes,
    skillMdTokensEst: Math.ceil(skillMdContent.length / 3.8),
    compactMdRel: `${dirRel}/compact.md`,
    compactMdContent,
    compactMdBytes,
    compactMdTokensEst: Math.ceil(compactMdContent.length / 3.8),
    antigravityLimitBytes: ANTIGRAVITY_BYTE_LIMIT,
    withinByteBudget: skillMdBytes <= ANTIGRAVITY_BYTE_LIMIT && compactMdBytes <= ANTIGRAVITY_BYTE_LIMIT,
    blake3,
    backups: backups.slice(0, 8),
  };
}

export function saveSkillFilesToDisk(
  workspaceRoot: string,
  rawSkillId: string,
  skillMdRaw: string,
  compactMdRaw?: string,
): SkillSaveResult {
  const { skillId, dirName, dirRel, dirAbs } = resolveSkillDirectory(workspaceRoot, rawSkillId);

  const s1 = sanitizeSecrets(skillMdRaw);
  const s2 = compactMdRaw !== undefined ? sanitizeSecrets(compactMdRaw) : null;
  const redactedSecrets = s1.redactedCount + (s2?.redactedCount ?? 0);

  fs.mkdirSync(dirAbs, { recursive: true });
  const skillMdAbs = path.join(dirAbs, 'SKILL.md');
  const compactMdAbs = path.join(dirAbs, 'compact.md');

  let backupPath: string | null = null;
  if (fs.existsSync(skillMdAbs)) {
    const prev = fs.readFileSync(skillMdAbs, 'utf8');
    const backupDir = path.join(workspaceRoot, '.omni', 'skill-backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const bName = `${dirName}-${stamp}.md`;
    fs.writeFileSync(path.join(backupDir, bName), prev, 'utf8');
    backupPath = `.omni/skill-backups/${bName}`;
  }

  const writtenPaths: string[] = [];
  fs.writeFileSync(skillMdAbs, s1.sanitized, 'utf8');
  writtenPaths.push(`${dirRel}/SKILL.md`);

  let compactContent = fs.existsSync(compactMdAbs) ? fs.readFileSync(compactMdAbs, 'utf8') : '';
  if (s2 !== null) {
    compactContent = s2.sanitized;
    fs.writeFileSync(compactMdAbs, compactContent, 'utf8');
    writtenPaths.push(`${dirRel}/compact.md`);
  }

  const skillMdBytes = Buffer.byteLength(s1.sanitized, 'utf8');
  const compactMdBytes = Buffer.byteLength(compactContent, 'utf8');

  return {
    ok: true,
    skillId,
    writtenPaths,
    backupPath,
    redactedSecrets,
    blake3: blake3Hex(`${s1.sanitized}\n---\n${compactContent}`),
    skillMdBytes,
    compactMdBytes,
    withinByteBudget: skillMdBytes <= ANTIGRAVITY_BYTE_LIMIT && compactMdBytes <= ANTIGRAVITY_BYTE_LIMIT,
  };
}

function countFilesRecursive(dir: string, extFilter?: string, maxDepth = 4): number {
  if (!fs.existsSync(dir) || maxDepth < 0) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (BLOCKED_DIR_NAMES.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      total += countFilesRecursive(full, extFilter, maxDepth - 1);
    } else if (!extFilter || entry.name.endsWith(extFilter)) {
      total += 1;
    }
  }
  return total;
}

export function runWorkspaceAutoSense(workspaceRoot: string, privacyScope: string): WorkspaceAutoSenseReport {
  const hasRustWorkspace = fs.existsSync(path.join(workspaceRoot, 'Cargo.toml'));
  const hasNodeWorkspace = fs.existsSync(path.join(workspaceRoot, 'package.json'));

  let workspaceName = 'OmniAgents OS';
  if (hasNodeWorkspace) {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(workspaceRoot, 'package.json'), 'utf8')) as { name?: string };
      if (pkg.name) workspaceName = pkg.name;
    } catch {
      // ignore malformed package.json
    }
  }

  const tsFiles = countFilesRecursive(path.join(workspaceRoot, 'src'), '.ts', 4) +
    countFilesRecursive(path.join(workspaceRoot, 'src'), '.tsx', 4);
  const rustFiles = countFilesRecursive(path.join(workspaceRoot, 'crates'), '.rs', 4);
  const skillDirs = fs.existsSync(path.join(workspaceRoot, 'skills'))
    ? fs.readdirSync(path.join(workspaceRoot, 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory()).length
    : 0;
  const patchFiles = fs.existsSync(path.join(workspaceRoot, 'patches'))
    ? fs.readdirSync(path.join(workspaceRoot, 'patches')).filter((f) => f.endsWith('.patch')).length
    : 0;
  const omniArtifacts = countFilesRecursive(path.join(workspaceRoot, '.omni'), undefined, 3);

  const detectedStacks: string[] = [];
  if (hasRustWorkspace || rustFiles > 0) detectedStacks.push(`Rust Workspace (${rustFiles} .rs)`);
  if (hasNodeWorkspace || tsFiles > 0) detectedStacks.push(`TypeScript + React (${tsFiles} .ts/.tsx)`);
  if (skillDirs > 0) detectedStacks.push(`SKILL.md Pack (${skillDirs} навыков)`);
  if (patchFiles > 0) detectedStacks.push(`Donor Patch-Overlay (${patchFiles} .patch)`);

  const recommendedProfile =
    privacyScope === 'AIRGAPPED_LOCAL_ONLY'
      ? 'max_security_airgap'
      : rustFiles > 0 && tsFiles > 20
        ? 'balanced_standard'
        : 'ultra_fast_local';

  const suggestedTasks: WorkspaceAutoSenseReport['suggestedTasks'] = [
    {
      id: 'sense-ast-impact',
      title: `AST-аудит и Test-Impact (${tsFiles} TS + ${rustFiles} RS)`,
      reason: `Обнаружено ${tsFiles} TypeScript и ${rustFiles} Rust файлов — высокий приоритет структурного контроля и графа тестов.`,
      prompt: 'Провести структурный поиск ast-grep по workspace, проверить зависимости через OmniTestImpact и убедиться в отсутствии .unwrap() и утечек секретов.',
      profile: recommendedProfile,
      coder: 'claude_code',
    },
    {
      id: 'sense-security-e2ee',
      title: `Полный аудит секретов и VaultCore (${omniArtifacts} артефактов .omni)`,
      reason: `В .omni/ записано ${omniArtifacts} живых файлов состояния и директив — рекомендуется прогон GitLeaks + PrivacyGate.`,
      prompt: 'Выполнить аудит безопасности gitleaks, проверить редакцию ключей через PrivacyGate и прогнать DCG-фильтр опасных команд в изолированном режиме.',
      profile: 'max_security_airgap',
      coder: 'omnicoder',
    },
    {
      id: 'sense-allsports-3d',
      title: `AllSports 3D + ${skillDirs} SKILL.md биомеханический контур`,
      reason: `Подтверждено ${skillDirs} папок SKILL.md и ${patchFiles} патчей доноров — доступен полный 5-фазный цикл кинематики и CAS.`,
      prompt: 'Провести кинематический аудит приседания со штангой powerlifting_back_squat, обнаружить вальгусный коллапс коленей и сгенерировать неразрушающий diff edits.json с коррекцией на 4 градуса.',
      profile: 'deep_research_audit',
      coder: 'cursor',
    },
  ];

  return {
    scannedAt: new Date().toISOString(),
    workspaceName,
    hasRustWorkspace,
    hasNodeWorkspace,
    counts: {
      tsFiles,
      rustFiles,
      skillDirs,
      patchFiles,
      omniArtifacts,
    },
    detectedStacks,
    recommendedProfile,
    suggestedTasks,
  };
}
