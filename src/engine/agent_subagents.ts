import crypto from 'node:crypto';
import { blake3Hex } from './core_engine';
import { sanitizeSecrets } from './distill_slides_science';
import type { RemoteAgentSession, RemoteCoderKind } from './remote_agent_bridge';
import {
  SUBAGENT_PRESETS,
  type SubagentRole,
} from './agent_client_helpers';

export {
  createDefaultPermissionRules,
  evaluatePermissionRule,
  extractThinkingBlock,
  SUBAGENT_PRESETS,
  type PermissionRuleAction,
  type SessionPermissionRule,
  type SubagentPreset,
  type SubagentRole,
} from './agent_client_helpers';

export function buildSubagentSpec(
  parent: RemoteAgentSession,
  role: SubagentRole,
  task: string,
  coderOverride?: RemoteCoderKind,
): {
  title: string;
  coder: RemoteCoderKind;
  model: string;
  executionMode: 'plan' | 'agent' | 'ask';
  customRules: string;
  pinnedSkills: string[];
  pinnedMcps: string[];
  prompt: string;
  subagentRole: SubagentRole;
  parentSessionId: string;
} {
  const preset = SUBAGENT_PRESETS[role] ?? SUBAGENT_PRESETS.explore;
  const cleanTask = String(task || '').trim();
  if (!cleanTask) {
    throw new Error('Укажите задачу для фонового субагента.');
  }
  const title = `[sub:${preset.shortTag}] ${cleanTask.slice(0, 52)}`;
  const pinnedSkills = Array.from(new Set([...preset.recommendedSkills, ...(parent.pinnedSkills ?? [])])).slice(0, 12);
  const pinnedMcps = Array.from(new Set(parent.pinnedMcps ?? [])).slice(0, 12);

  return {
    title,
    coder: coderOverride || parent.coder,
    model: parent.model,
    executionMode: preset.executionMode,
    customRules: `${preset.systemRules}\nРодительская сессия: ${parent.title} (${parent.id}).`,
    pinnedSkills,
    pinnedMcps,
    prompt: cleanTask,
    subagentRole: preset.role,
    parentSessionId: parent.id,
  };
}

export function buildSubagentMergeSummary(child: RemoteAgentSession): {
  markdown: string;
  redactedSecrets: number;
  blake3: string;
} {
  const lastAgentMsg = [...(child.messages ?? [])].reverse().find((m) => m.role === 'agent' || m.role === 'tool');
  const rawAnswer = lastAgentMsg?.content?.trim() || 'Субагент ещё не сформировал финальный ответ.';
  const cleaned = sanitizeSecrets(rawAnswer.slice(0, 3200));
  const toolSummary = (lastAgentMsg?.toolCalls ?? [])
    .slice(0, 6)
    .map((tc) => `- \`${tc.tool}\` (${tc.status}, ${tc.durationMs} мс)`)
    .join('\n');

  const roleLabel = child.subagentRole ? SUBAGENT_PRESETS[child.subagentRole]?.label || child.subagentRole : 'Субагент';
  const markdown = [
    `### Отчёт субагента · ${roleLabel} (${child.title})`,
    `Кодер: \`${child.coder}\` · Модель: \`${child.model}\` · Сообщений: ${child.messages.length}`,
    toolSummary ? `\n**Использованные инструменты:**\n${toolSummary}` : '',
    `\n**Выводы:**\n${cleaned.sanitized}`,
  ]
    .filter(Boolean)
    .join('\n');

  const blake3 = blake3Hex(`merge:${child.id}:${markdown}:${crypto.randomBytes(4).toString('hex')}`).slice(0, 16);
  return {
    markdown,
    redactedSecrets: cleaned.redactedCount,
    blake3,
  };
}
