export type MobileDiffLineKind = 'meta' | 'hunk' | 'add' | 'del' | 'ctx';

export interface MobileDiffLine {
  kind: MobileDiffLineKind;
  text: string;
  oldLine: number | null;
  newLine: number | null;
}

export interface ParsedMobileDiff {
  lines: MobileDiffLine[];
  addedCount: number;
  removedCount: number;
  hunksCount: number;
}

/**
 * Parses a unified diff string into line-numbered structured entries for colored mobile rendering.
 * Pattern adapted from open-source mobile agent clients (Happy Coder / OpenCode Mobile).
 */
export function parseUnifiedDiffLines(unifiedDiff: string): ParsedMobileDiff {
  if (!unifiedDiff || !unifiedDiff.trim()) {
    return { lines: [], addedCount: 0, removedCount: 0, hunksCount: 0 };
  }

  const rawLines = unifiedDiff.replace(/\r\n/g, '\n').split('\n');
  const lines: MobileDiffLine[] = [];
  let oldNum: number | null = null;
  let newNum: number | null = null;
  let addedCount = 0;
  let removedCount = 0;
  let hunksCount = 0;

  for (const raw of rawLines) {
    if (
      raw.startsWith('diff --git ') ||
      raw.startsWith('index ') ||
      raw.startsWith('--- ') ||
      raw.startsWith('+++ ') ||
      raw.startsWith('new file mode') ||
      raw.startsWith('deleted file mode')
    ) {
      lines.push({ kind: 'meta', text: raw, oldLine: null, newLine: null });
      continue;
    }

    const hunkMatch = /^@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@/.exec(raw);
    if (hunkMatch) {
      oldNum = Number(hunkMatch[1]);
      newNum = Number(hunkMatch[2]);
      hunksCount += 1;
      lines.push({ kind: 'hunk', text: raw, oldLine: null, newLine: null });
      continue;
    }

    if (raw.startsWith('+')) {
      addedCount += 1;
      lines.push({ kind: 'add', text: raw, oldLine: null, newLine: newNum });
      if (newNum !== null) newNum += 1;
      continue;
    }

    if (raw.startsWith('-')) {
      removedCount += 1;
      lines.push({ kind: 'del', text: raw, oldLine: oldNum, newLine: null });
      if (oldNum !== null) oldNum += 1;
      continue;
    }

    if (raw.startsWith(' ')) {
      lines.push({ kind: 'ctx', text: raw, oldLine: oldNum, newLine: newNum });
      if (oldNum !== null) oldNum += 1;
      if (newNum !== null) newNum += 1;
      continue;
    }

    if (raw.length > 0) {
      lines.push({ kind: 'meta', text: raw, oldLine: null, newLine: null });
    }
  }

  return { lines, addedCount, removedCount, hunksCount };
}

export interface MobileQuickReply {
  label: string;
  prompt: string;
}

/**
 * Generates contextual one-tap follow-up chips inspired by Happy Coder interactive responses.
 */
export function buildMobileFollowUpChips(content: string, coder: string): MobileQuickReply[] {
  const lower = (content || '').toLowerCase();
  const chips: MobileQuickReply[] = [];

  if (/(ошибк|error|fail|timeout|404|502|exception|warn)/i.test(lower)) {
    chips.push({ label: 'Найти причину', prompt: 'Найди точную причину ошибки и предложи минимальный фикс' });
    chips.push({ label: 'Проверить тестами', prompt: '!npm test' });
  } else if (/(diff|патч|файл|src\/|server\.ts|компонент)/i.test(lower)) {
    chips.push({ label: 'Показать diff', prompt: '!git status --short' });
    chips.push({ label: 'Запустить проверки', prompt: '!npm run lint' });
  }

  if (/(план|plan|шаг|phase|dag)/i.test(lower)) {
    chips.push({ label: 'Выполнить план', prompt: 'Выполни первый незавершённый шаг плана и отчитайся кратко' });
  }

  if (chips.length < 2) {
    chips.push({ label: 'Краткий итог', prompt: 'Сформулируй итог в 3 коротких пунктах' });
    chips.push({
      label: coder === 'opencode' ? '/gitleaks src' : 'Аудит безопасности',
      prompt: coder === 'opencode' ? '/gitleaks src' : '/gitleaks src',
    });
  }

  // Deduplicate by label and cap at 3 chips for small mobile screens
  const seen = new Set<string>();
  return chips
    .filter((c) => {
      if (seen.has(c.label)) return false;
      seen.add(c.label);
      return true;
    })
    .slice(0, 3);
}

export interface TerminalKeyDef {
  id: string;
  label: string;
  value: string;
  action: 'insert' | 'history_up' | 'history_down' | 'run' | 'clear_input' | 'interrupt';
}

/**
 * Touch-friendly mobile terminal accessory keybar (inspired by OpenCode Mobile & VibeTunnel).
 */
export const MOBILE_TERMINAL_KEYBAR: TerminalKeyDef[] = [
  { id: 'ctrl-c', label: 'Ctrl+C', value: '', action: 'interrupt' },
  { id: 'hist-up', label: '↑', value: '', action: 'history_up' },
  { id: 'hist-dn', label: '↓', value: '', action: 'history_down' },
  { id: 'slash', label: '/', value: '/', action: 'insert' },
  { id: 'dash', label: '--', value: '--', action: 'insert' },
  { id: 'pipe', label: '|', value: ' | ', action: 'insert' },
  { id: 'and', label: '&&', value: ' && ', action: 'insert' },
  { id: 'git-st', label: 'git st', value: 'git status --short', action: 'run' },
  { id: 'git-df', label: 'git diff', value: 'git diff --stat', action: 'run' },
  { id: 'npm-lint', label: 'lint', value: 'npm run lint', action: 'run' },
  { id: 'rg-pfx', label: 'rg ', value: 'rg ', action: 'insert' },
  { id: 'clr', label: 'CLR', value: '', action: 'clear_input' },
];

export const MOBILE_MODEL_PRESETS: Array<{ id: string; label: string; tag: string }> = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite', tag: 'Быстро (~0.6с)' },
  { id: 'gemini-helium', label: 'Gemini Helium', tag: 'Глубоко' },
  { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6', tag: 'Код' },
  { id: 'gpt-5.3-codex', label: 'GPT-5.3 Codex', tag: 'CLI' },
  { id: 'qwen2.5-coder:7b-instruct-q4_K_M', label: 'Qwen2.5-Coder 7B', tag: 'Local' },
];

export interface MinimalSessionForBadges {
  status: string;
  diffProposals?: Array<{ status: string }>;
  promptQueue?: string[];
}

export interface MobileSessionBadges {
  runningCount: number;
  pendingDiffsCount: number;
  queuedPromptsCount: number;
  waitingHitlCount: number;
  totalAttentionCount: number;
}

export function computeMobileSessionBadges(
  sessions: MinimalSessionForBadges[],
  pendingHitlCount: number,
): MobileSessionBadges {
  let runningCount = 0;
  let pendingDiffsCount = 0;
  let queuedPromptsCount = 0;

  for (const s of sessions) {
    if (s.status === 'running') runningCount += 1;
    if (s.diffProposals) {
      for (const d of s.diffProposals) {
        if (d.status === 'pending') pendingDiffsCount += 1;
      }
    }
    if (s.promptQueue) {
      queuedPromptsCount += s.promptQueue.length;
    }
  }

  return {
    runningCount,
    pendingDiffsCount,
    queuedPromptsCount,
    waitingHitlCount: Math.max(0, pendingHitlCount),
    totalAttentionCount: Math.max(0, pendingHitlCount) + pendingDiffsCount,
  };
}

export function buildCompactDiffStats(
  proposals: Array<{ status: string; addedLines: number; removedLines: number }>,
): { pending: number; added: number; removed: number } {
  let pending = 0;
  let added = 0;
  let removed = 0;
  for (const p of proposals) {
    if (p.status === 'pending') {
      pending += 1;
      added += p.addedLines || 0;
      removed += p.removedLines || 0;
    }
  }
  return { pending, added, removed };
}

export function formatNotificationSummary(title: string, body: string, maxLen = 140): { title: string; body: string } {
  const cleanTitle = String(title || 'OmniAgents Mobile').replace(/\s+/g, ' ').trim().slice(0, 64);
  const compactBody = String(body || '').replace(/\s+/g, ' ').trim();
  const safeBody = compactBody.length > maxLen ? `${compactBody.slice(0, maxLen - 1)}…` : compactBody;
  return { title: cleanTitle, body: safeBody };
}
