// Pure browser- and Node-compatible helpers for OpenCode granular permissions,
// subagent presets, and collapsible Extended Thinking (<think>...</think>) parsing.

export type PermissionRuleAction = 'allow' | 'ask' | 'deny';

export interface SessionPermissionRule {
  id: string;
  pattern: string;
  action: PermissionRuleAction;
  description?: string;
}

export function createDefaultPermissionRules(): SessionPermissionRule[] {
  return [
    { id: 'perm-read', pattern: 'read_file*', action: 'allow', description: 'Чтение файлов репозитория' },
    { id: 'perm-rg', pattern: 'omni_rg_*', action: 'allow', description: 'Быстрый поиск по коду (ripgrep)' },
    { id: 'perm-git-read', pattern: 'git status*', action: 'allow', description: 'Статус Git без изменений' },
    { id: 'perm-git-diff', pattern: 'git diff*', action: 'allow', description: 'Просмотр diff изменений' },
    { id: 'perm-edit', pattern: 'edit_file*', action: 'ask', description: 'Правки исходников на диске' },
    { id: 'perm-shell', pattern: 'shell:*', action: 'ask', description: 'Произвольные команды терминала (!shell)' },
    { id: 'perm-git-push', pattern: 'git push*', action: 'deny', description: 'Запрет неконтролируемого push' },
    { id: 'perm-env', pattern: '*.env*', action: 'deny', description: 'Запрет доступа к секретам .env' },
    { id: 'perm-rm-rf', pattern: '*rm -rf*', action: 'deny', description: 'Блокировка рекурсивного удаления' },
  ];
}

function globToRegex(pattern: string): RegExp {
  const escaped = pattern
    .trim()
    .toLowerCase()
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`, 'i');
}

export function evaluatePermissionRule(
  rules: SessionPermissionRule[] | undefined,
  target: string,
  autoAccept = false,
): {
  decision: PermissionRuleAction;
  matchedRule: SessionPermissionRule | null;
  reason: string;
} {
  const list = Array.isArray(rules) && rules.length > 0 ? rules : createDefaultPermissionRules();
  const normalized = target.trim().toLowerCase();
  const withoutPrefix = normalized.replace(/^(shell:|tool:)/, '').trim();

  let matchedAllow: SessionPermissionRule | null = null;
  let matchedAsk: SessionPermissionRule | null = null;

  // Deny rules ALWAYS win, regardless of order or autoAccept
  for (const rule of list) {
    if (!rule.pattern.trim()) continue;
    const re = globToRegex(rule.pattern);
    const hits = re.test(normalized) || re.test(withoutPrefix);
    if (!hits) continue;
    if (rule.action === 'deny') {
      return {
        decision: 'deny',
        matchedRule: rule,
        reason: `Заблокировано правилом «${rule.pattern}» (${rule.description || 'deny'})`,
      };
    }
    if (rule.action === 'ask' && !matchedAsk) matchedAsk = rule;
    if (rule.action === 'allow' && !matchedAllow) matchedAllow = rule;
  }

  if (matchedAllow) {
    return {
      decision: 'allow',
      matchedRule: matchedAllow,
      reason: `Разрешено правилом «${matchedAllow.pattern}»`,
    };
  }

  if (matchedAsk) {
    if (autoAccept) {
      return {
        decision: 'allow',
        matchedRule: matchedAsk,
        reason: `Auto-Accept разрешил правило «${matchedAsk.pattern}»`,
      };
    }
    return {
      decision: 'ask',
      matchedRule: matchedAsk,
      reason: `Требуется подтверждение HITL по правилу «${matchedAsk.pattern}»`,
    };
  }

  if (autoAccept) {
    return {
      decision: 'allow',
      matchedRule: null,
      reason: 'Разрешено режимом Auto-Accept (нет запрещающих правил)',
    };
  }

  return {
    decision: 'ask',
    matchedRule: null,
    reason: 'По умолчанию требуется подтверждение HITL',
  };
}

export type SubagentRole = 'explore' | 'plan' | 'review' | 'test' | 'security';

export interface SubagentPreset {
  role: SubagentRole;
  label: string;
  shortTag: string;
  executionMode: 'plan' | 'agent' | 'ask';
  defaultPromptPrefix: string;
  recommendedSkills: string[];
  systemRules: string;
}

export const SUBAGENT_PRESETS: Record<SubagentRole, SubagentPreset> = {
  explore: {
    role: 'explore',
    label: 'Исследователь кода',
    shortTag: 'explore',
    executionMode: 'ask',
    defaultPromptPrefix: '/rg',
    recommendedSkills: ['token-context-hygiene', 'spec-traceability-guard'],
    systemRules:
      'Ты фоновый субагент-исследователь (explore). Только чтение и поиск: быстро найди нужные символы, маршруты и зависимости, верни сжатый отчёт с точными путями file:line.',
  },
  plan: {
    role: 'plan',
    label: 'Архитектор (Plan)',
    shortTag: 'plan',
    executionMode: 'plan',
    defaultPromptPrefix: '',
    recommendedSkills: ['arch-spec-to-contract'],
    systemRules:
      'Ты фоновый субагент-архитектор (plan). Не изменяй файлы; составь пошаговый технический план с рисками, контрактами API и критериями приёмки.',
  },
  review: {
    role: 'review',
    label: 'Кросс-ревьюер',
    shortTag: 'review',
    executionMode: 'ask',
    defaultPromptPrefix: '',
    recommendedSkills: ['cross-model-reviewer', 'ai-slop-cleanup-refactor'],
    systemRules:
      'Ты фоновый субагент-ревьюер (review). Проверь логику, граничные случаи, типы TypeScript/Rust и отсутствие регрессий; выдай список замечаний по приоритету.',
  },
  test: {
    role: 'test',
    label: 'Тестировщик и QA',
    shortTag: 'test',
    executionMode: 'agent',
    defaultPromptPrefix: '/typecheck',
    recommendedSkills: ['mutation-property-testing'],
    systemRules:
      'Ты фоновый субагент QA (test). Прогоняй проверки типов, юнит-тесты и диагностику; сообщай точные коды ошибок и воспроизводимые шаги.',
  },
  security: {
    role: 'security',
    label: 'Аудитор безопасности',
    shortTag: 'security',
    executionMode: 'ask',
    defaultPromptPrefix: '',
    recommendedSkills: ['security-redteam-audit', 'crypto-sqlcipher-zeroize'],
    systemRules:
      'Ты фоновый субагент безопасности (security). Проверяй утечки секретов, инъекции, выход за пределы каталога и обходы политик; фиксируй строгие рекомендации.',
  },
};

export function extractThinkingBlock(rawContent: string): {
  thinking: string | null;
  answer: string;
} {
  if (!rawContent) return { thinking: null, answer: '' };
  const match = rawContent.match(/<(think|thinking)>([\s\S]*?)<\/\1>/i);
  if (!match) {
    return { thinking: null, answer: rawContent };
  }
  const thinking = match[2].trim();
  const answer = rawContent.replace(match[0], '').trim();
  return {
    thinking: thinking.length > 0 ? thinking : null,
    answer: answer || rawContent,
  };
}
