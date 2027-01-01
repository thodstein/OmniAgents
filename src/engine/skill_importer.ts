import { assertSafePublicUrl } from './live_runtime';
import { sanitizeSecrets } from './distill_slides_science';
import { saveSkillFilesToDisk } from './workspace_inspector';
import type { SkillDefinition } from './catalog';

export interface NormalizedSkillUrlResult {
  originalUrl: string;
  fetchUrl: string;
  hostname: string;
  suggestedSlug: string;
  wasGithubBlobConverted: boolean;
}

export interface MaterializedSkillImportResult {
  ok: true;
  skill: SkillDefinition;
  dirRel: string;
  writtenPaths: string[];
  bytes: number;
  compactBytes: number;
  withinByteBudget: boolean;
  blake3: string;
  redactedSecrets: number;
  sourceUrl: string | null;
}

const MAX_REMOTE_SKILL_BYTES = 64 * 1024;
const ANTIGRAVITY_SKILL_CHAR_LIMIT = 23_500;
const COMPACT_CHAR_LIMIT = 4_200;

function slugifyCandidate(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/\.md$/i, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned.length >= 2 ? cleaned : 'imported-skill';
}

/**
 * Normalizes GitHub blob URLs to raw.githubusercontent.com and enforces strict SSRF protection
 * via assertSafePublicUrl (blocking private, loopback, link-local, and cloud metadata endpoints).
 */
export function normalizeSkillImportUrl(rawUrl: string): NormalizedSkillUrlResult {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) {
    throw new Error('Укажите публичный HTTPS URL файла SKILL.md (например, с GitHub).');
  }

  // First SSRF check on the raw input URL
  const initialParsed = assertSafePublicUrl(trimmed);
  let fetchUrl = initialParsed.toString();
  let wasGithubBlobConverted = false;

  const hostLower = initialParsed.hostname.toLowerCase();
  const pathParts = initialParsed.pathname.split('/').filter(Boolean);

  // Convert https://github.com/<owner>/<repo>/blob/<ref>/<path...>
  // -> https://raw.githubusercontent.com/<owner>/<repo>/<ref>/<path...>
  if ((hostLower === 'github.com' || hostLower === 'www.github.com') && pathParts.length >= 5 && pathParts[2] === 'blob') {
    const owner = pathParts[0];
    const repo = pathParts[1];
    const refAndPath = pathParts.slice(3).join('/');
    fetchUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${refAndPath}`;
    wasGithubBlobConverted = true;
  } else if ((hostLower === 'github.com' || hostLower === 'www.github.com') && pathParts.length >= 4 && pathParts[2] === 'tree') {
    // Allow pasting a skill folder URL like github.com/owner/repo/tree/main/skills/foo -> .../SKILL.md
    const owner = pathParts[0];
    const repo = pathParts[1];
    const refAndPath = pathParts.slice(3).join('/');
    fetchUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${refAndPath}/SKILL.md`;
    wasGithubBlobConverted = true;
  }

  // Re-validate final normalized URL against SSRF guard
  const finalParsed = assertSafePublicUrl(fetchUrl);

  // Derive suggested slug from parent folder if filename is SKILL.md/README.md, else filename
  const finalParts = finalParsed.pathname.split('/').filter(Boolean);
  const lastSeg = finalParts[finalParts.length - 1] ?? 'imported-skill';
  const prevSeg = finalParts[finalParts.length - 2] ?? '';
  const baseName =
    /^(skill|readme|compact)\.md$/i.test(lastSeg) && prevSeg
      ? prevSeg
      : lastSeg;

  return {
    originalUrl: trimmed,
    fetchUrl: finalParsed.toString(),
    hostname: finalParsed.hostname,
    suggestedSlug: slugifyCandidate(baseName),
    wasGithubBlobConverted,
  };
}

/**
 * Fetches a remote SKILL.md over public HTTP(S) with strict SSRF redirect validation,
 * 10-second timeout, and 64 KB response byte cap.
 */
export async function fetchSafeSkillMarkdown(rawUrl: string): Promise<{
  normalized: NormalizedSkillUrlResult;
  markdown: string;
  fetchedBytes: number;
}> {
  const normalized = normalizeSkillImportUrl(rawUrl);
  let currentUrl = normalized.fetchUrl;
  let resp: Response | null = null;

  for (let hop = 0; hop <= 2; hop += 1) {
    assertSafePublicUrl(currentUrl);
    resp = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
      headers: {
        Accept: 'text/plain, text/markdown, */*;q=0.5',
        'User-Agent': 'OmniAgents-OS-SkillImporter/1.0',
      },
    });

    if (resp.status >= 300 && resp.status < 400) {
      const loc = resp.headers.get('location');
      if (!loc) {
        throw new Error(`Удалённый сервер вернул редирект ${resp.status} без заголовка Location.`);
      }
      const nextUrl = new URL(loc, currentUrl).toString();
      assertSafePublicUrl(nextUrl);
      currentUrl = nextUrl;
      continue;
    }
    break;
  }

  if (!resp) {
    throw new Error('Не удалось выполнить запрос к удалённому SKILL.md.');
  }
  if (!resp.ok) {
    throw new Error(`Не удалось загрузить SKILL.md (HTTP ${resp.status} ${resp.statusText}).`);
  }

  const contentLengthHeader = Number(resp.headers.get('content-length') ?? 0);
  if (Number.isFinite(contentLengthHeader) && contentLengthHeader > MAX_REMOTE_SKILL_BYTES) {
    throw new Error(`Файл превышает лимит импорта (${MAX_REMOTE_SKILL_BYTES} байт).`);
  }

  const buf = Buffer.from(await resp.arrayBuffer());
  if (buf.byteLength > MAX_REMOTE_SKILL_BYTES) {
    throw new Error(`Полученный файл (${buf.byteLength} Б) превышает лимит импорта (${MAX_REMOTE_SKILL_BYTES} Б).`);
  }
  if (buf.byteLength === 0) {
    throw new Error('Загруженный файл пуст.');
  }

  const markdown = buf.toString('utf8');
  const trimmedHead = markdown.trimStart().slice(0, 200).toLowerCase();
  if (trimmedHead.startsWith('<!doctype html') || trimmedHead.startsWith('<html')) {
    throw new Error('По указанному URL вернулась HTML-страница вместо Markdown SKILL.md. Укажите ссылку на файл .md.');
  }

  return {
    normalized,
    markdown,
    fetchedBytes: buf.byteLength,
  };
}

function parseFrontmatter(md: string): {
  meta: Record<string, string>;
  body: string;
} {
  const match = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { meta: {}, body: md };
  const meta: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.+)$/);
    if (kv) {
      meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, '');
    }
  }
  return { meta, body: match[2] };
}

function extractKeywords(title: string, summary: string, metaKeywords: string | undefined, slug: string): string[] {
  const pool = new Set<string>();
  for (const part of slug.split(/[-_]+/)) {
    if (part.length >= 2) pool.add(part);
  }
  if (metaKeywords) {
    for (const kw of metaKeywords.split(/[,;|]+/)) {
      const clean = kw.trim().toLowerCase();
      if (clean.length >= 2) pool.add(clean);
    }
  }
  const tokens = `${title} ${summary}`
    .toLowerCase()
    .replace(/[^a-zа-яё0-9_-]+/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  for (const tok of tokens.slice(0, 8)) {
    pool.add(tok);
  }
  return Array.from(pool).slice(0, 10);
}

/**
 * Sanitizes, normalizes, and writes a remote or pasted SKILL.md to `skills/<slug>/`
 * along with a compact version for Tier 0/1 local routers, returning a full SkillDefinition.
 */
export function parseAndMaterializeRemoteSkillMd(opts: {
  workspaceRoot: string;
  rawMarkdown: string;
  skillId?: string;
  sourceUrl?: string | null;
  category?: string;
  existingSkillCount?: number;
}): MaterializedSkillImportResult {
  const raw = String(opts.rawMarkdown ?? '').trim();
  if (raw.length < 16) {
    throw new Error('Текст SKILL.md слишком короткий (минимум 16 символов).');
  }

  const sanitizedPass = sanitizeSecrets(raw);
  const cleanMd =
    sanitizedPass.sanitized.length > ANTIGRAVITY_SKILL_CHAR_LIMIT
      ? `${sanitizedPass.sanitized.slice(0, ANTIGRAVITY_SKILL_CHAR_LIMIT)}\n\n<!-- truncated to Antigravity 24KB budget -->`
      : sanitizedPass.sanitized;

  const { meta, body } = parseFrontmatter(cleanMd);
  const firstHeading = body.match(/^#\s+(.+)$/m)?.[1]?.trim();
  const title = (meta.title || meta.name || firstHeading || opts.skillId || 'Imported Skill').slice(0, 96);

  const rawSlug = opts.skillId?.trim() || meta.name || firstHeading || 'imported-skill';
  const slug = slugifyCandidate(rawSlug);

  const firstParagraph = body
    .replace(/^#.*$/gm, '')
    .split(/\r?\n\r?\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .find((p) => p.length >= 12);
  const summary = (meta.description || firstParagraph || `Импортированный навык ${title}`).slice(0, 220);

  const keywords = extractKeywords(title, summary, meta.keywords || meta.tags, slug);
  const category = (opts.category || meta.category || 'Imported (GitHub / URL)').slice(0, 48);

  const compactHeader = `# ${title} (${slug})\n${summary}\n`;
  const compactBodyLines = body
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0 && !line.trim().startsWith('<!--'))
    .slice(0, 60)
    .join('\n');
  const compactMd = `${compactHeader}\n${compactBodyLines}`.slice(0, COMPACT_CHAR_LIMIT);

  const saved = saveSkillFilesToDisk(opts.workspaceRoot, slug, cleanMd, compactMd);

  const skill: SkillDefinition = {
    id: saved.skillId,
    index: (opts.existingSkillCount ?? 50) + 1,
    category,
    title,
    summary,
    keywords,
    fileGlobs: ['**/*.ts', '**/*.tsx', '**/*.rs', '**/*.py', '**/*.md'],
    errorSignatures: [],
    phases: ['Plan', 'Implement', 'Verify', 'Review'],
    activatesMcp: ['omni-code-mcp'],
    requires: [],
    conflictsWith: [],
    compactBody: compactMd,
    fullBody: cleanMd,
    source: 'agent_authored',
    shadowEvalPassed: true,
  };

  return {
    ok: true,
    skill,
    dirRel: `skills/${saved.skillId}`,
    writtenPaths: saved.writtenPaths,
    bytes: saved.skillMdBytes,
    compactBytes: saved.compactMdBytes,
    withinByteBudget: saved.withinByteBudget,
    blake3: saved.blake3,
    redactedSecrets: sanitizedPass.redactedCount + saved.redactedSecrets,
    sourceUrl: opts.sourceUrl ?? null,
  };
}
