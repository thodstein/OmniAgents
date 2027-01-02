import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface AtomicReadResult<T> {
  data: T;
  source: 'primary' | 'backup' | 'default';
  recovered: boolean;
  error?: string;
}

export interface WalEntry<T = unknown> {
  ts: string;
  op: string;
  hash: string;
  payload: T;
}

function sha256Short(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16);
}

/**
 * Crash-safe atomic JSON writer:
 * 1. Writes payload to `<file>.<pid>.<rand>.tmp`
 * 2. Calls `fsyncSync` on temp file descriptor so Windows NTFS flushes bytes
 * 3. Rotates existing primary file into `<file>.bak`
 * 4. Atomically renames temp file into primary path
 */
export function writeJsonAtomic<T>(filePath: string, data: T): { bytes: number; hash: string } {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const serialized = JSON.stringify(data, null, 2);
  const hash = sha256Short(serialized);
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  const bakPath = `${filePath}.bak`;

  const fd = fs.openSync(tmpPath, 'w');
  try {
    const buf = Buffer.from(serialized, 'utf8');
    fs.writeSync(fd, buf, 0, buf.length);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }

  if (fs.existsSync(filePath)) {
    try {
      fs.copyFileSync(filePath, bakPath);
    } catch {
      // Keep write proceeding even if backup copy fails on locked FS
    }
  }
  fs.renameSync(tmpPath, filePath);
  return { bytes: Buffer.byteLength(serialized, 'utf8'), hash };
}

/**
 * Safe JSON reader with automatic `.bak` recovery if primary file is truncated/corrupted.
 */
export function readJsonWithBackup<T>(filePath: string, fallback: T): AtomicReadResult<T> {
  const bakPath = `${filePath}.bak`;

  if (fs.existsSync(filePath)) {
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      if (raw.trim().length > 0) {
        return { data: JSON.parse(raw) as T, source: 'primary', recovered: false };
      }
    } catch (err) {
      // Fall through to backup recovery
      if (fs.existsSync(bakPath)) {
        try {
          const bakRaw = fs.readFileSync(bakPath, 'utf8');
          const parsed = JSON.parse(bakRaw) as T;
          writeJsonAtomic(filePath, parsed);
          return {
            data: parsed,
            source: 'backup',
            recovered: true,
            error: `Primary JSON corrupted (${err instanceof Error ? err.message : 'parse error'}); restored from .bak`,
          };
        } catch {
          // Both primary and backup unreadable; return default
        }
      }
      return {
        data: fallback,
        source: 'default',
        recovered: false,
        error: err instanceof Error ? err.message : 'parse error',
      };
    }
  }

  if (fs.existsSync(bakPath)) {
    try {
      const bakRaw = fs.readFileSync(bakPath, 'utf8');
      const parsed = JSON.parse(bakRaw) as T;
      return { data: parsed, source: 'backup', recovered: true };
    } catch {
      // ignore invalid backup
    }
  }

  return { data: fallback, source: 'default', recovered: false };
}

/**
 * Append-only WAL (Write-Ahead Log) JSONL helper for crash-recoverable event streams.
 */
export function appendWalEvent<T>(walPath: string, op: string, payload: T): WalEntry<T> {
  fs.mkdirSync(path.dirname(walPath), { recursive: true });
  const payloadStr = JSON.stringify(payload);
  const entry: WalEntry<T> = {
    ts: new Date().toISOString(),
    op,
    hash: sha256Short(`${op}:${payloadStr}`),
    payload,
  };
  fs.appendFileSync(walPath, `${JSON.stringify(entry)}\n`, 'utf8');
  return entry;
}

export function readWalEvents<T = unknown>(walPath: string, maxItems = 200): WalEntry<T>[] {
  if (!fs.existsSync(walPath)) return [];
  const raw = fs.readFileSync(walPath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const out: WalEntry<T>[] = [];
  for (let i = Math.max(0, lines.length - maxItems); i < lines.length; i += 1) {
    try {
      const parsed = JSON.parse(lines[i]) as WalEntry<T>;
      if (parsed && typeof parsed.op === 'string') out.push(parsed);
    } catch {
      // Skip partial trailing line after crash
    }
  }
  return out;
}

export function compactWal(walPath: string, keepLast = 100): { kept: number; dropped: number } {
  if (!fs.existsSync(walPath)) return { kept: 0, dropped: 0 };
  const raw = fs.readFileSync(walPath, 'utf8');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length <= keepLast) return { kept: lines.length, dropped: 0 };
  const keptLines = lines.slice(lines.length - keepLast);
  const tmpPath = `${walPath}.${process.pid}.compact.tmp`;
  fs.writeFileSync(tmpPath, `${keptLines.join('\n')}\n`, 'utf8');
  fs.renameSync(tmpPath, walPath);
  return { kept: keptLines.length, dropped: lines.length - keptLines.length };
}
