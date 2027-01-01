import { blake3Hex } from './core_engine';
import type { RemoteCoderKind } from './remote_agent_bridge';

export interface SwarmRaceContenderInput {
  sessionId: string;
  sessionTitle: string;
  coder: RemoteCoderKind;
  model: string;
  ok: boolean;
  reply: string;
  error?: string;
  latencyMs: number;
  toolCallsCount: number;
  backendUsed: string;
  worktreeBranch?: string;
}

export interface SwarmRaceScoredContender extends SwarmRaceContenderInput {
  rank: number;
  score: number;
  isWinner: boolean;
  scoreBreakdown: string;
  replyPreview: string;
}

export interface SwarmRaceSummary {
  raceId: string;
  createdAt: string;
  prompt: string;
  totalContenders: number;
  succeededCount: number;
  winnerSessionId: string | null;
  winnerCoder: RemoteCoderKind | null;
  winnerTitle: string | null;
  winnerScore: number;
  marginVsRunnerUp: number;
  contenders: SwarmRaceScoredContender[];
  blake3: string;
}

const VALID_REMOTE_CODERS: RemoteCoderKind[] = [
  'antigravity',
  'opencode',
  'claude_code',
  'omnicoder',
  'cursor',
  'codex',
];

/**
 * Deterministic rubric scoring a single Swarm Race contender across
 * grounding, code/file specificity, tool usage, latency, and clean completion.
 */
export function scoreSwarmRaceContender(input: SwarmRaceContenderInput): {
  score: number;
  scoreBreakdown: string;
} {
  const cleanReply = String(input.reply ?? '').trim();
  if (!input.ok || cleanReply.length < 8) {
    return {
      score: 0,
      scoreBreakdown: input.error ? `0 (ошибка: ${input.error.slice(0, 48)})` : '0 (пустой ответ)',
    };
  }

  let score = 0;
  const parts: string[] = [];

  // 1) Substance & completeness (up to 32 pts)
  const substance = cleanReply.length >= 220 ? 32 : cleanReply.length >= 80 ? 24 : 14;
  score += substance;
  parts.push(`+${substance} полнота`);

  // 2) Code / file / structured evidence (up to 22 pts)
  const hasFileRef = /(?:src|server|crates|skills|scripts|package\.json)[/.\w-]*/i.test(cleanReply);
  const hasCodeFenceOrInline = /`[^`]+`/.test(cleanReply);
  const hasStructure = /(?:^|\n)\s*(?:#|\d+\.|-|\*)\s+/m.test(cleanReply);
  const evidence = (hasFileRef ? 9 : 0) + (hasCodeFenceOrInline ? 7 : 0) + (hasStructure ? 6 : 0);
  if (evidence > 0) {
    score += evidence;
    parts.push(`+${evidence} факты/код`);
  }

  // 3) Real tool execution depth (up to 20 pts)
  const toolPts = Math.min(20, Math.max(0, input.toolCallsCount) * 6);
  if (toolPts > 0) {
    score += toolPts;
    parts.push(`+${toolPts} tools(${input.toolCallsCount})`);
  }

  // 4) Latency efficiency (up to 16 pts)
  const latMs = Math.max(1, input.latencyMs);
  const latPts = latMs <= 1200 ? 16 : latMs <= 3500 ? 12 : latMs <= 8000 ? 8 : 4;
  score += latPts;
  parts.push(`+${latPts} ${Math.round(latMs)}мс`);

  // 5) Worktree isolation & real non-fallback backend bonus (up to 10 pts)
  const isoPts = input.worktreeBranch ? 5 : 0;
  const liveBackendPts = input.backendUsed && input.backendUsed !== 'error' ? 5 : 0;
  if (isoPts + liveBackendPts > 0) {
    score += isoPts + liveBackendPts;
    parts.push(`+${isoPts + liveBackendPts} контур`);
  }

  return {
    score: Math.min(100, score),
    scoreBreakdown: parts.join(' · '),
  };
}

export function rankSwarmRaceResults(params: {
  raceId: string;
  prompt: string;
  contenders: SwarmRaceContenderInput[];
  createdAt?: string;
}): SwarmRaceSummary {
  const scored = params.contenders.map((c) => {
    const { score, scoreBreakdown } = scoreSwarmRaceContender(c);
    const clean = String(c.reply ?? '').trim();
    return {
      ...c,
      rank: 0,
      score,
      isWinner: false,
      scoreBreakdown,
      replyPreview: clean.length > 420 ? `${clean.slice(0, 420)}…` : clean,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.latencyMs - b.latencyMs;
  });

  const ranked: SwarmRaceScoredContender[] = scored.map((item, idx) => ({
    ...item,
    rank: idx + 1,
    isWinner: idx === 0 && item.ok && item.score > 0,
  }));

  const winner = ranked.find((r) => r.isWinner) ?? null;
  const runnerUp = ranked.length > 1 ? ranked[1] : null;
  const marginVsRunnerUp = winner && runnerUp ? Math.max(0, winner.score - runnerUp.score) : winner?.score ?? 0;

  const digestSource = `${params.raceId}|${params.prompt}|${ranked.map((r) => `${r.sessionId}:${r.score}:${r.latencyMs}`).join(',')}`;

  return {
    raceId: params.raceId,
    createdAt: params.createdAt ?? new Date().toISOString(),
    prompt: params.prompt,
    totalContenders: ranked.length,
    succeededCount: ranked.filter((r) => r.ok).length,
    winnerSessionId: winner?.sessionId ?? null,
    winnerCoder: winner?.coder ?? null,
    winnerTitle: winner?.sessionTitle ?? null,
    winnerScore: winner?.score ?? 0,
    marginVsRunnerUp,
    contenders: ranked,
    blake3: blake3Hex(digestSource),
  };
}

export function mapOrchestratorCoderToRemoteCoder(raw: string | undefined): RemoteCoderKind {
  const clean = String(raw ?? '').trim().toLowerCase();
  if (clean.includes('claude')) return 'claude_code';
  if (clean.includes('codex')) return 'codex';
  if (clean.includes('opencode')) return 'opencode';
  if (clean.includes('cursor')) return 'cursor';
  if (clean.includes('omnicoder')) return 'omnicoder';
  if (clean.includes('antigravity') || clean.includes('gemini')) return 'antigravity';
  return VALID_REMOTE_CODERS.includes(clean as RemoteCoderKind)
    ? (clean as RemoteCoderKind)
    : 'claude_code';
}

export interface DagDispatchSeedInput {
  prompt: string;
  coder?: string;
  detectedDomain?: string;
  policyProfile?: string;
  selectedSkills?: string[];
  selectedMcps?: string[];
  steps?: Array<{ title: string; phase?: string; targetId?: string }>;
}

export function buildDagAgentSeedPayload(input: DagDispatchSeedInput): {
  title: string;
  coder: RemoteCoderKind;
  pinnedSkills: string[];
  pinnedMcps: string[];
  todoTitles: string[];
  kickoffPrompt: string;
} {
  const cleanPrompt = String(input.prompt ?? '').trim();
  const domainTag = String(input.detectedDomain ?? 'DAG').trim().slice(0, 28);
  const title = `DAG · ${domainTag}${cleanPrompt ? `: ${cleanPrompt.slice(0, 32)}` : ''}`.slice(0, 72);
  const coder = mapOrchestratorCoderToRemoteCoder(input.coder);
  const pinnedSkills = Array.from(new Set((input.selectedSkills ?? []).filter(Boolean))).slice(0, 10);
  const pinnedMcps = Array.from(new Set((input.selectedMcps ?? []).filter(Boolean))).slice(0, 10);
  const todoTitles = (input.steps ?? [])
    .map((s) => {
      const t = String(s.title ?? '').trim();
      const target = s.targetId ? ` [${s.targetId}]` : '';
      return t ? `${t}${target}`.slice(0, 120) : '';
    })
    .filter(Boolean)
    .slice(0, 12);

  const kickoffPrompt = [
    `[Авто-Оркестратор DAG · профиль ${input.policyProfile || 'balanced_standard'}]`,
    cleanPrompt,
    pinnedSkills.length > 0 ? `Закреплённые навыки: ${pinnedSkills.join(', ')}` : '',
    todoTitles.length > 0 ? `Шаги плана (${todoTitles.length}): ${todoTitles.slice(0, 5).join(' → ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    title,
    coder,
    pinnedSkills,
    pinnedMcps,
    todoTitles,
    kickoffPrompt,
  };
}
