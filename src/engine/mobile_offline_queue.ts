/**
 * Offline action queue for OmniAgents Mobile Companion.
 * Pure, testable FIFO queue with idempotency deduplication, retry cap,
 * and safe partial flush semantics when connectivity drops.
 */

export type OfflineActionKind = 'send_prompt' | 'resolve_approval' | 'session_command';

export interface OfflineQueuedAction {
  id: string;
  idempotencyKey: string;
  kind: OfflineActionKind;
  sessionId: string;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  lastError?: string;
}

export interface FlushResult {
  sent: OfflineQueuedAction[];
  failed: OfflineQueuedAction[];
  dropped: OfflineQueuedAction[];
  remaining: OfflineQueuedAction[];
}

export const OFFLINE_QUEUE_STORAGE_KEY = 'omni_mobile_offline_queue_v1';
export const DEFAULT_MAX_RETRIES = 4;

export function enqueueOfflineAction(
  queue: OfflineQueuedAction[],
  input: {
    idempotencyKey: string;
    kind: OfflineActionKind;
    sessionId: string;
    payload: Record<string, unknown>;
  },
  maxQueueSize = 50,
): OfflineQueuedAction[] {
  // Deduplicate by idempotencyKey so double-taps on spotty mobile networks never fire twice
  if (queue.some((item) => item.idempotencyKey === input.idempotencyKey)) {
    return queue;
  }
  const nextItem: OfflineQueuedAction = {
    id: `oq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    idempotencyKey: input.idempotencyKey,
    kind: input.kind,
    sessionId: input.sessionId,
    payload: input.payload,
    createdAt: new Date().toISOString(),
    attempts: 0,
  };
  const updated = [...queue, nextItem];
  return updated.length > maxQueueSize ? updated.slice(updated.length - maxQueueSize) : updated;
}

export function dequeueOfflineAction(queue: OfflineQueuedAction[], id: string): OfflineQueuedAction[] {
  return queue.filter((item) => item.id !== id);
}

export async function flushOfflineQueue(
  queue: OfflineQueuedAction[],
  executor: (action: OfflineQueuedAction) => Promise<void>,
  maxRetries = DEFAULT_MAX_RETRIES,
): Promise<FlushResult> {
  const sent: OfflineQueuedAction[] = [];
  const failed: OfflineQueuedAction[] = [];
  const dropped: OfflineQueuedAction[] = [];
  const remaining: OfflineQueuedAction[] = [];

  for (const item of queue) {
    try {
      await executor(item);
      sent.push(item);
    } catch (err) {
      const nextAttempts = item.attempts + 1;
      const errMsg = err instanceof Error ? err.message : String(err);
      const updated: OfflineQueuedAction = { ...item, attempts: nextAttempts, lastError: errMsg };
      if (nextAttempts >= maxRetries) {
        dropped.push(updated);
      } else {
        failed.push(updated);
        remaining.push(updated);
      }
    }
  }

  return { sent, failed, dropped, remaining };
}

export function loadOfflineQueueFromStorage(): OfflineQueuedAction[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueuedAction[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineQueueToStorage(queue: OfflineQueuedAction[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(queue));
  } catch {
    // ignore storage quota errors
  }
}
