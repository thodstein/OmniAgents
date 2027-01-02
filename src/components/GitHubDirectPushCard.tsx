import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ExternalLink, GitBranch, LogOut, Play, ShieldCheck, Upload } from 'lucide-react';
import { apiGet, apiPost } from '../api/client';

interface GitHubStatus {
  connected: boolean;
  login: string | null;
  oauthConfigured: boolean;
  envTokenConfigured: boolean;
  callbackPath: string;
}

interface PushResult {
  ok: boolean;
  dryRun: boolean;
  owner: string;
  repo: string;
  branch: string;
  baseBranch: string;
  commitMessage: string;
  filesCount: number;
  binaryCount?: number;
  totalBytes: number;
  dirCounts?: Record<string, number>;
  skippedFiles?: Array<{ path: string; reason: string }>;
  treeBlake3: string;
  filesPreview: Array<{ path: string; sizeBytes: number; blake3: string; encoding?: 'utf-8' | 'base64' }>;
  commitSha?: string;
  branchUrl?: string;
  compareUrl?: string;
  createdNewBranch?: boolean;
  error?: string;
}

export const GitHubDirectPushCard: React.FC<{ defaultBranch?: string }> = ({
  defaultBranch = 'feat/omniagents-v8-frankenstein',
}) => {
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [owner, setOwner] = useState('');
  const [repo, setRepo] = useState('omniagents-os');
  const [branch, setBranch] = useState(defaultBranch);
  const [baseBranch, setBaseBranch] = useState('main');
  const [commitMessage, setCommitMessage] = useState('feat: OmniAgents OS v8.1 full workspace sync');
  const [connecting, setConnecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PushResult | null>(null);
  const [showAllFiles, setShowAllFiles] = useState(false);
  const [fileFilter, setFileFilter] = useState('');

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const refreshStatus = async () => {
    try {
      const s = await apiGet<GitHubStatus>('/api/auth/github/status');
      setStatus(s);
    } catch {
      // ignore initial check failure
    }
  };

  useEffect(() => {
    void refreshStatus();
  }, []);

  useEffect(() => {
    const handleMsg = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        void refreshStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(String(event.data?.error || 'Ошибка авторизации GitHub'));
      }
    };
    window.addEventListener('message', handleMsg);
    return () => {
      window.removeEventListener('message', handleMsg);
      stopPolling();
    };
  }, []);

  const handleConnectOAuth = async () => {
    setError(null);
    setConnecting(true);
    try {
      const res = await fetch('/api/auth/github/url', { credentials: 'include' });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Не удалось получить URL авторизации GitHub.');
      }
      const popup = window.open(data.url, 'github_oauth_popup', 'width=640,height=720');
      if (!popup) {
        setConnecting(false);
        setError('Разрешите всплывающие окна в браузере для подключения GitHub.');
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        await refreshStatus();
      }, 500);
    } catch (err) {
      setConnecting(false);
      setError((err as Error).message);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/github/logout', { method: 'POST', credentials: 'include' });
      await refreshStatus();
    } catch {
      // ignore
    }
  };

  const handlePush = async (dryRun: boolean) => {
    setError(null);
    setResult(null);
    if (!owner.trim() || !repo.trim() || !branch.trim()) {
      setError('Укажите owner, repo и ветку GitHub.');
      return;
    }
    setBusy(true);
    try {
      const resp = await fetch('/api/git/push-github', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner, repo, branch, baseBranch, commitMessage, dryRun }),
      });
      const data = (await resp.json()) as PushResult;
      setResult(data);
      if (!data.ok && data.error) {
        setError(data.error);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const canPushLive = Boolean(status?.connected || status?.envTokenConfigured);
  const callbackUrl = typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback';
  const filteredPreview = result
    ? result.filesPreview.filter((f) => !fileFilter.trim() || f.path.toLowerCase().includes(fileFilter.trim().toLowerCase()))
    : [];
  const visiblePreview = showAllFiles ? filteredPreview : filteredPreview.slice(0, 12);

  return (
    <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
          <Upload className="w-3.5 h-3.5 text-indigo-500" />
          Прямой GitHub Push (OAuth / Git Data API)
        </div>
        <div className="flex items-center gap-2 text-[11px] font-mono">
          {status?.connected ? (
            <>
              <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" />
                @{status.login || 'connected'}
              </span>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="text-slate-500 hover:text-red-500 inline-flex items-center gap-1"
              >
                <LogOut className="w-3 h-3" />
                Выйти
              </button>
            </>
          ) : status?.envTokenConfigured ? (
            <span className="text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              GITHUB_TOKEN (server)
            </span>
          ) : (
            <button
              type="button"
              disabled={connecting}
              onClick={() => void handleConnectOAuth()}
              className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-sans font-medium disabled:opacity-60 transition-colors"
            >
              {connecting ? 'Ожидание OAuth...' : 'Подключить GitHub (OAuth)'}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Owner / Организация</span>
          <input
            aria-label="GitHub owner"
            type="text"
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            placeholder="owner (напр. octocat)"
            className="w-full px-2.5 py-1.5 font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Репозиторий</span>
          <input
            aria-label="GitHub repo"
            type="text"
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
            placeholder="omniagents-os"
            className="w-full px-2.5 py-1.5 font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Целевая ветка</span>
          <input
            aria-label="GitHub целевая ветка"
            type="text"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            placeholder="feat/branch"
            className="w-full px-2.5 py-1.5 font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          />
        </label>
        <label className="space-y-1">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">Базовая ветка</span>
          <input
            aria-label="GitHub базовая ветка"
            type="text"
            value={baseBranch}
            onChange={(e) => setBaseBranch(e.target.value)}
            placeholder="main"
            className="w-full px-2.5 py-1.5 font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
          />
        </label>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          aria-label="Сообщение коммита GitHub"
          type="text"
          value={commitMessage}
          onChange={(e) => setCommitMessage(e.target.value)}
          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void handlePush(true)}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <Play className="w-3.5 h-3.5" />
          Dry-Run манифест
        </button>
        <button
          type="button"
          disabled={busy || !canPushLive}
          onClick={() => void handlePush(false)}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
        >
          <GitBranch className="w-3.5 h-3.5" />
          {busy ? 'Отправка...' : 'Запушить в GitHub'}
        </button>
      </div>

      <p className="text-[11px] text-slate-500 dark:text-slate-400">
        Callback URL для GitHub OAuth App: <span className="font-mono select-all">{callbackUrl}</span> · Ключи <span className="font-mono">GITHUB_CLIENT_ID</span> / <span className="font-mono">GITHUB_CLIENT_SECRET</span> (или <span className="font-mono">GITHUB_TOKEN</span>) хранятся строго на сервере.
      </p>

      {error && (
        <div role="alert" className="p-2.5 rounded bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {result && (
        <div className="p-3 rounded bg-slate-950 border border-slate-800 font-mono text-[11px] text-slate-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={result.ok ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
              {result.dryRun ? 'DRY-RUN ГОТОВ' : result.ok ? 'ПУШ ВЫПОЛНЕН' : 'ОШИБКА'} · {result.filesCount} файлов
              {result.binaryCount ? ` (бинарных: ${result.binaryCount})` : ''} · {(result.totalBytes / 1024 / 1024).toFixed(2)} МБ
            </span>
            <span className="text-slate-400">BLAKE3 {result.treeBlake3.slice(0, 12)}…</span>
          </div>

          {result.dirCounts && Object.keys(result.dirCounts).length > 0 && (
            <div className="text-[10px] text-slate-300 flex flex-wrap gap-x-3 gap-y-1 border-t border-slate-800 pt-1.5">
              {Object.entries(result.dirCounts).map(([dir, cnt]) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => {
                    setFileFilter(dir === '(root)' ? '' : `${dir}/`);
                    setShowAllFiles(true);
                  }}
                  className="hover:text-sky-400 underline-offset-2 hover:underline"
                >
                  {dir}: {cnt}
                </button>
              ))}
            </div>
          )}

          {result.commitSha && result.branchUrl && (
            <div className="flex flex-wrap items-center gap-3 text-sky-400">
              <span>SHA: {result.commitSha.slice(0, 10)}</span>
              <a href={result.branchUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                Открыть ветку <ExternalLink className="w-3 h-3" />
              </a>
              {result.compareUrl && (
                <a href={result.compareUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline">
                  Создать PR <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          )}

          {result.filesPreview.length > 0 && (
            <div className="space-y-1.5 border-t border-slate-800 pt-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  aria-label="Фильтр файлов перед пушем"
                  value={fileFilter}
                  onChange={(e) => setFileFilter(e.target.value)}
                  placeholder="Фильтр пути (напр. src/, skills/, server.ts)"
                  className="px-2 py-1 text-[10px] rounded bg-slate-900 border border-slate-700 text-slate-200 flex-1 min-w-[160px]"
                />
                <button
                  type="button"
                  onClick={() => setShowAllFiles((v) => !v)}
                  className="text-[10px] text-sky-400 hover:underline whitespace-nowrap"
                >
                  {showAllFiles ? 'Свернуть' : `Показать все (${filteredPreview.length})`}
                </button>
              </div>
              <div className="text-[10px] text-slate-400 max-h-40 overflow-y-auto">
                {visiblePreview.map((f) => (
                  <div key={f.path} className="truncate">
                    + {f.path} ({f.sizeBytes} Б{f.encoding === 'base64' ? ', bin' : ''})
                  </div>
                ))}
                {!showAllFiles && filteredPreview.length > 12 && (
                  <div className="text-slate-500">…и ещё {filteredPreview.length - 12} файлов (нажмите «Показать все»)</div>
                )}
              </div>
            </div>
          )}

          {result.skippedFiles && result.skippedFiles.length > 0 && (
            <div className="text-[10px] text-amber-400/90 border-t border-slate-800 pt-1.5">
              Пропущено ({result.skippedFiles.length}): {result.skippedFiles.map((s) => `${s.path} [${s.reason}]`).join(', ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
