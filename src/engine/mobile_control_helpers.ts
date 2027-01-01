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
  { id: 'omniroute/auto', label: 'OmniRoute Auto (Smart)', tag: 'Router 429' },
  { id: 'omniroute/coding-best', label: 'OmniRoute Coding Best', tag: 'Router' },
  { id: 'omniroute/local-first', label: 'OmniRoute Local First', tag: '0 ₽' },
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

export interface SlashCommandSpec {
  cmd: string;
  template: string;
  label: string;
  description: string;
  category: 'git' | 'code' | 'mcp' | 'agent';
}

export const SLASH_COMMAND_CATALOG: SlashCommandSpec[] = [
  { cmd: '/git', template: '/git', label: '/git', description: 'Статус Git: ветка, staged/unstaged файлы и последние коммиты', category: 'git' },
  { cmd: '/branch', template: '/branch ', label: '/branch [имя]', description: 'Список веток или переключение / создание новой Git-ветки', category: 'git' },
  { cmd: '/worktree', template: '/worktree ', label: '/worktree [ветка]', description: 'Создать или показать изолированный Git worktree для текущей сессии', category: 'git' },
  { cmd: '/diff', template: '/diff ', label: '/diff <файл> [цель]', description: 'AI Code Review и генерация реального Diff-патча (Unified Diff)', category: 'git' },
  { cmd: '/typecheck', template: '/typecheck', label: '/typecheck', description: 'Реальная проверка типов TypeScript (tsc --noEmit)', category: 'code' },
  { cmd: '/test', template: '/test', label: '/test [файл]', description: 'Запуск автотестов проекта через node --test (tsx)', category: 'code' },
  { cmd: '/rg', template: '/rg ', label: '/rg <текст>', description: 'Быстрый полнотекстовый поиск по коду репозитория', category: 'code' },
  { cmd: '/fd', template: '/fd ', label: '/fd <маска>', description: 'Поиск файлов проекта по имени или расширению', category: 'code' },
  { cmd: '/gitleaks', template: '/gitleaks src', label: '/gitleaks [папка]', description: 'Сканирование утечек токенов и секретов в коде', category: 'code' },
  { cmd: '/mcp', template: '/mcp', label: '/mcp [запрос]', description: 'Список встроенных и внешних HTTP/stdio MCP-серверов', category: 'mcp' },
  { cmd: '/mcp run', template: '/mcp run ', label: '/mcp run <tool> [json]', description: 'Вызвать любой встроенный MCP-инструмент (omni_ast_skeleton, omni_rg_search, omni_d2_render...)', category: 'mcp' },
  { cmd: '/skill', template: '/skill ', label: '/skill <id|запрос>', description: 'Чтение реального SKILL.md с диска или поиск по 52 навыкам', category: 'mcp' },
  { cmd: '/handoff', template: '/handoff ', label: '/handoff <sessionId> <задача>', description: 'P2P передача задачи и контекста в другую агентную сессию (Loop Guard)', category: 'agent' },
  { cmd: '/coders', template: '/coders', label: '/coders', description: 'Скан CLI-кодеров в PATH, Ollama, WS-демонов и конфигов проекта', category: 'agent' },
  { cmd: '/dag', template: '/dag ', label: '/dag <задача>', description: 'Запуск 5-фазного автономного DAG-конвейера с Merkle-корнем', category: 'agent' },
  { cmd: '/research', template: '/research ', label: '/research <тема>', description: 'Deep Research по коду и научным базам (arXiv, Crossref, PubMed)', category: 'agent' },
  { cmd: '/undo', template: '/undo', label: '/undo', description: 'Откатить последний ход диалога (OpenCode Undo Stack)', category: 'agent' },
  { cmd: '/redo', template: '/redo', label: '/redo', description: 'Вернуть отменённый ход диалога (OpenCode Redo Stack)', category: 'agent' },
  { cmd: '/subagent', template: '/subagent explore ', label: '/subagent <role> <задача>', description: 'Запустить фонового субагента (explore|plan|review|test|security) и слить отчёт', category: 'agent' },
  { cmd: '/status', template: '/status', label: '/status', description: 'Состояние флота, WebSocket-клиентов, квот и PrivacyGate', category: 'agent' },
  { cmd: '/compact', template: '/compact', label: '/compact', description: 'Сжатие истории контекста текущей сессии со счётчиком токенов', category: 'agent' },
  { cmd: '/help', template: '/help', label: '/help', description: 'Полная справка по всем живым slash-командам и режимам', category: 'agent' },
];

