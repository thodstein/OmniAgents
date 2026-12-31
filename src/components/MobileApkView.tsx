import React, { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Download, Mic, PauseCircle, Play, RefreshCw, ShieldAlert, Smartphone, Terminal, Trash2, X } from 'lucide-react';
import { apiGet, apiPost, type OmniAppState } from '../api/client';
import { ExplainDisclosure } from './ExplainDisclosure';

interface HostPairingInfo {
  hostname: string;
  platform: string;
  nodeVersion: string;
  uptimeSec: number;
  appVersion: string;
  lanAddresses: Array<{ name: string; address: string }>;
  pairingUrl: string;
  archiveFiles: number;
  distillFiles: number;
  availableReleases: string[];
}

interface Props {
  state: OmniAppState;
  onRefresh: () => Promise<void>;
}

type MobileTab = 'fleet' | 'terminal' | 'deck' | 'models' | 'studio';

export const MobileApkView: React.FC<Props> = ({ state, onRefresh }) => {
  const [tab, setTab] = useState<MobileTab>('fleet');
  const [mobileTheme, setMobileTheme] = useState<'dark_obsidian' | 'oled_black' | 'daylight_paper'>('dark_obsidian');
  const [termInput, setTermInput] = useState('git status -sb');
  const [termLogs, setTermLogs] = useState<string[]>([
    '[OmniMCP] Lazy Hydration активен: 11 stdio + 22 HTTP тулов в окне',
  ]);
  const [pairing, setPairing] = useState<HostPairingInfo | null>(null);
  const [activeDeck, setActiveDeck] = useState<{ slides: Array<{ index: number; title: string; bodyText: string; speakerNotes: string }> } | null>(null);
  const [slideIndex, setSlideIndex] = useState(1);
  const [voiceNoteInput, setVoiceNoteInput] = useState('Уточнить VRAM budget 5.2 ГБ на слайде');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    apiGet<HostPairingInfo>('/api/mobile/pairing')
      .then((info) => {
        setPairing(info);
        setTermLogs((prev) => [
          `[Host] ${info.hostname} (${info.platform}, Node ${info.nodeVersion}) → ${info.pairingUrl}`,
          ...prev,
        ]);
      })
      .catch(() => {});
    apiGet<{ deck: { slides: Array<{ index: number; title: string; bodyText: string; speakerNotes: string }> } }>('/api/slides/active')
      .then((d) => setActiveDeck(d.deck))
      .catch(() => {});
  }, []);

  const pendingApprovals = state.approvals.filter((a) => a.status === 'pending');

  const handleMacro = async (label: string, endpoint: string, body: Record<string, unknown> = {}) => {
    setStatusMsg(null);
    try {
      await apiPost(endpoint, body);
      setStatusMsg(`Макрос "${label}" выполнен на хост-станции.`);
      await onRefresh();
    } catch (err) {
      setStatusMsg(`Ошибка: ${(err as Error).message}`);
    }
  };

  const runPtyCommand = async (cmdToRun: string) => {
    const clean = cmdToRun.trim();
    if (!clean) return;
    try {
      const res = await apiPost<{
        allowed: boolean;
        verdict?: string;
        reason?: string;
        exitCode?: number;
        durationMs?: number;
        stdout?: string;
        stderr?: string;
      }>('/api/mobile/exec', { command: clean });

      if (!res.allowed) {
        setTermLogs((prev) => [
          ...prev,
          `$ ${clean}`,
          `[DCG ${res.verdict}] ${res.reason}`,
        ]);
      } else {
        setTermLogs((prev) => [
          ...prev,
          `$ ${clean} (exit=${res.exitCode ?? 0}, ${res.durationMs ?? 0} мс)`,
          ...(res.stdout ? [res.stdout] : []),
          ...(res.stderr ? [`STDERR: ${res.stderr}`] : []),
        ]);
      }
      setTermInput('');
      await onRefresh();
    } catch (err) {
      setTermLogs((prev) => [...prev, `$ ${clean}`, `ERROR: ${(err as Error).message}`]);
    }
  };

  const handleTerminalExec = async (e: React.FormEvent) => {
    e.preventDefault();
    await runPtyCommand(termInput);
  };

  const handleLiveSlideNote = async () => {
    if (!voiceNoteInput.trim()) return;
    try {
      const res = await apiPost<{ ok: boolean; deck: { slides: Array<{ index: number; title: string; bodyText: string; speakerNotes: string }> } }>(
        '/api/slides/live-edit',
        { slideIndex, noteAppend: voiceNoteInput.trim() },
      );
      setActiveDeck(res.deck);
      setStatusMsg(`Заметка к слайду #${slideIndex} сохранена на диск (.omni/active-deck.json).`);
    } catch (err) {
      setStatusMsg(`Ошибка правки слайда: ${(err as Error).message}`);
    }
  };

  const handleApprove = async (id: string, decision: 'approved' | 'rejected') => {
    await apiPost(`/api/approvals/${id}`, { decision });
    setStatusMsg(decision === 'approved' ? 'Аппрув отправлен с Android APK.' : 'Отклонено с Android APK.');
    await onRefresh();
  };

  const phoneSurfaceClass =
    mobileTheme === 'oled_black'
      ? 'bg-black text-slate-100 border-slate-800'
      : mobileTheme === 'daylight_paper'
        ? 'bg-slate-50 text-slate-900 border-slate-300'
        : 'bg-[#0B0F17] text-slate-100 border-slate-700';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
      {/* Left: Specification & Transport Status */}
      <div className="lg:col-span-5 space-y-5">
        <div className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              OmniAgents Mobile (Android ARM64 APK)
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Нативный клиент на Flutter 3.x (Impeller) + Rust FFI (<span className="font-mono">flutter_rust_bridge v2</span>). Исходник живёт в <span className="font-mono">mobile/omni_agents_mobile/</span> и собирается в APK через <span className="font-mono">.github/workflows/release.yml</span>.
          </p>

          <ExplainDisclosure
            compact
            title="Зачем Android APK-компаньон и 5-вкладочный LAN-пульт?"
            what="Показывает живые сетевые интерфейсы хоста для сопряжения, релизные артефакты и даёт интерактивный мобильный пульт: Флот, Терминал (через dcg), HITL-аппрувы, LoRA/Доноры и Пульт докладчика."
            why="Позволяет одобрять рискованные команды, освобождать VRAM и управлять обучением/слайдами прямо со смартфона в локальной сети."
          />

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
              <span className="text-slate-500">Хост / Платформа</span>
              <span className="font-mono text-emerald-700 dark:text-emerald-400">
                {pairing ? `${pairing.hostname} · ${pairing.platform}` : 'определение…'}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
              <span className="text-slate-500">URL спаривания / Runtime</span>
              <span className="font-mono text-slate-700 dark:text-slate-300">
                {pairing ? `${pairing.pairingUrl} · ${pairing.nodeVersion}` : 'загрузка…'}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
              <span className="text-slate-500">LAN IPv4 интерфейсы</span>
              <span className="font-mono text-slate-700 dark:text-slate-300">
                {pairing && pairing.lanAddresses.length > 0
                  ? pairing.lanAddresses.map((a) => `${a.name}: ${a.address}`).join(', ')
                  : 'только localhost'}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
              <span className="text-slate-500">Файлы archive / distill</span>
              <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                {pairing ? `${pairing.archiveFiles} / ${pairing.distillFiles}` : '—'}
              </span>
            </div>
            {pairing && pairing.availableReleases.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
                <div className="text-slate-500">Манифесты релизов на диске ({pairing.availableReleases.join(', ')}):</div>
                <div className="flex flex-wrap gap-2">
                  {['latest.json', 'SHA256SUMS.txt', 'BLAKE3SUMS.txt'].map((file) => (
                    <a
                      key={file}
                      href={`/api/releases/download?version=${encodeURIComponent(pairing.availableReleases[0])}&file=${encodeURIComponent(file)}`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-mono text-[11px] text-blue-600 dark:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Download className="w-3 h-3" />
                      {file}
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">Тема omnicore_theme</div>
            <div className="flex gap-1.5">
              {([
                ['dark_obsidian', 'Dark Obsidian'],
                ['oled_black', 'OLED Black'],
                ['daylight_paper', 'Daylight Paper'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMobileTheme(key)}
                  className={`px-2.5 py-1.5 text-xs rounded border ${
                    mobileTheme === key
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {statusMsg && (
          <div role="status" className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">
            {statusMsg}
          </div>
        )}
      </div>

      {/* Right: Interactive 5-Tab Android APK Companion Shell */}
      <div className="lg:col-span-7 flex justify-center">
        <div className={`w-full max-w-[410px] rounded-2xl border-2 shadow-xl overflow-hidden flex flex-col ${phoneSurfaceClass}`}>
          {/* Mobile Header */}
          <div className="px-4 py-3 border-b border-slate-800/40 flex items-center justify-between text-xs">
            <span className="font-semibold">OmniAgents Mobile {state.appVersion}</span>
            <span className="font-mono text-emerald-500">LAN · {state.vramUsedMb} МБ VRAM</span>
          </div>

          {/* Mobile Viewport */}
          <div className="p-4 min-h-[470px] flex-1 overflow-y-auto space-y-4">
            {tab === 'fleet' && (
              <div className="space-y-3">
                <div className="text-sm font-semibold">Вкладка 1. Флот и Ночное обучение</div>
                <div className="p-3 rounded-lg border border-slate-700/50 space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span>RTX 3060 VRAM</span>
                    <span className="font-mono tabular-nums">{state.vramUsedMb} / 5200 МБ</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Новые золотые трассы OmniDistill</span>
                    <span className="font-mono tabular-nums">{state.distillTraces.length}</span>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleMacro('Обучить локальную модель', '/api/distill/train-and-exam', { template: 'gemma3' })}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded bg-blue-600 text-white text-xs font-medium"
                    >
                      <Play className="w-3 h-3" />
                      Обучить сейчас
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMacro('Пауза и освободить VRAM', '/api/distill/train-and-exam', { preemptTest: true })}
                      className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded border border-amber-600 text-amber-500 text-xs font-medium"
                    >
                      <PauseCircle className="w-3 h-3" />
                      Освободить VRAM
                    </button>
                  </div>
                </div>
                <div className="space-y-2">
                  {state.workers.slice(0, 3).map((w) => (
                    <div key={w.id} className="p-2.5 rounded border border-slate-700/40 text-xs">
                      <div className="font-medium truncate">{w.title}</div>
                      <div className="text-slate-400 font-mono mt-0.5">{w.worktreeBranch} · -{w.tokensSavedPct}% токенов</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'terminal' && (
              <div className="space-y-3">
                <div className="text-sm font-semibold">Вкладка 2. Терминал PTY/ACP и Код</div>
                <div className="p-3 rounded bg-black/70 text-emerald-300 font-mono text-[11px] space-y-1.5 min-h-[240px] max-h-[260px] overflow-y-auto border border-slate-800">
                  {termLogs.map((l, i) => (
                    <div key={i} className="break-words">{l}</div>
                  ))}
                </div>
                <form onSubmit={handleTerminalExec} className="flex gap-1.5">
                  <input
                    aria-label="Команда мобильного терминала PTY"
                    type="text"
                    value={termInput}
                    onChange={(e) => setTermInput(e.target.value)}
                    className="flex-1 px-2.5 py-2 text-xs font-mono rounded bg-slate-900 text-slate-100 border border-slate-700"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 text-xs rounded bg-blue-600 text-white font-medium"
                  >
                    Run
                  </button>
                </form>
                <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                  {['fd src/engine', 'rg executeRealWorkerPipeline', 'bat package.json', 'gitleaks src', 'omni-frankenstein --help', 'rm -rf /'].map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        setTermInput(k);
                        void runPtyCommand(k);
                      }}
                      className="px-2 py-1 rounded border border-slate-700 hover:bg-slate-800"
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {tab === 'deck' && (
              <div className="space-y-4">
                <div className="text-sm font-semibold">Вкладка 3. Аппрувы и Пульт (Command Deck)</div>
                <div className="space-y-2">
                  {pendingApprovals.length === 0 ? (
                    <p className="text-xs text-slate-400">Очередь HITL пуста.</p>
                  ) : (
                    pendingApprovals.map((a) => (
                      <div key={a.id} className="p-2.5 rounded border border-amber-700/50 space-y-2 text-xs">
                        <div className="flex items-center gap-1.5 text-amber-500 font-medium">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>{a.source}</span>
                        </div>
                        <div className="font-mono break-all">{a.commandOrAction}</div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleApprove(a.id, 'approved')}
                            className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded bg-emerald-600 text-white"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApprove(a.id, 'rejected')}
                            className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded bg-red-600 text-white"
                          >
                            <X className="w-3.5 h-3.5" />
                            Reject
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-700/50 text-xs">
                  <button
                    type="button"
                    onClick={() => handleMacro('Очистить OmniGC', '/api/gc/run')}
                    className="inline-flex items-center justify-center gap-1.5 p-2.5 rounded border border-slate-700 hover:bg-slate-800/60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Очистить OmniGC
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMacro('Собрать релиз GitHub', '/api/releases/build', { version: 'v8.1.2' })}
                    className="inline-flex items-center justify-center gap-1.5 p-2.5 rounded border border-slate-700 hover:bg-slate-800/60"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Собрать релиз
                  </button>
                </div>
              </div>
            )}

            {tab === 'models' && (
              <div className="space-y-3 text-xs">
                <div className="text-sm font-semibold">Вкладка 4. Модели, Доноры и Аккаунты</div>
                {state.loras.map((l) => (
                  <div key={l.id} className="p-2.5 rounded border border-slate-700/50 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono font-semibold truncate">{l.filename}</div>
                      <div className="text-slate-400">Exam {(l.shadowExamScore * 100).toFixed(1)}% · {l.sizeMb} МБ</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleMacro(`Активировать ${l.filename}`, '/api/distill/activate-lora', { loraId: l.id })}
                      className={`px-2.5 py-1 rounded ${l.active ? 'bg-emerald-600 text-white' : 'border border-slate-600'}`}
                    >
                      {l.active ? 'Активен' : 'Выбрать'}
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => handleMacro('Обновить всех доноров', '/api/registry/update-donor', { updateAll: true })}
                  className="w-full py-2 rounded bg-blue-600 text-white font-medium"
                >
                  Обновить доноров (Patch-Overlay + Canary)
                </button>
              </div>
            )}

            {tab === 'studio' && (() => {
              const totalSlides = Math.max(1, activeDeck?.slides.length ?? 1);
              const curSlide = activeDeck?.slides.find((s) => s.index === slideIndex) ?? activeDeck?.slides[0];
              return (
                <div className="space-y-3 text-xs">
                  <div className="text-sm font-semibold">Вкладка 5. Студия и Пульт докладчика</div>
                  <div className="p-3.5 rounded-lg border border-slate-700/60 space-y-2.5">
                    <div className="flex items-center justify-between font-mono text-slate-400">
                      <span>Presenter Remote · .omni/active-deck.json</span>
                      <span>Слайд {slideIndex} / {totalSlides}</span>
                    </div>
                    {curSlide && (
                      <div className="p-2.5 rounded bg-slate-900/60 border border-slate-800 space-y-1 text-left">
                        <div className="font-semibold text-slate-100">{curSlide.title}</div>
                        <div className="text-[11px] text-slate-300 line-clamp-3">{curSlide.bodyText}</div>
                        <div className="text-[10px] font-mono text-emerald-400 whitespace-pre-wrap">{curSlide.speakerNotes}</div>
                      </div>
                    )}
                    <div className="flex justify-center gap-3 pt-1">
                      <button
                        type="button"
                        aria-label="Предыдущий слайд"
                        onClick={() => setSlideIndex((s) => Math.max(1, s - 1))}
                        className="p-2.5 rounded-lg border border-slate-700 hover:bg-slate-800"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        aria-label="Следующий слайд"
                        onClick={() => setSlideIndex((s) => Math.min(totalSlides, s + 1))}
                        className="p-2.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <input
                      aria-label="Заметка докладчика к слайду"
                      type="text"
                      value={voiceNoteInput}
                      onChange={(e) => setVoiceNoteInput(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs rounded bg-slate-900 text-slate-100 border border-slate-700"
                    />
                    <button
                      type="button"
                      onClick={handleLiveSlideNote}
                      className="w-full inline-flex items-center justify-center gap-2 py-2 rounded border border-blue-600/60 hover:bg-blue-950/50 text-blue-300"
                    >
                      <Mic className="w-4 h-4 text-blue-500" />
                      Сохранить правку слайда #{slideIndex}
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Mobile 5-Tab Bottom Navigation Bar */}
          <nav aria-label="Навигация Android APK" className="grid grid-cols-5 border-t border-slate-800/50 text-[11px]">
            {([
              ['fleet', 'Флот'],
              ['terminal', 'Терминал'],
              ['deck', 'Пульт'],
              ['models', 'Модели'],
              ['studio', 'Студия'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`py-3 text-center font-medium transition-colors ${
                  tab === key ? 'text-blue-500 bg-blue-500/10' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
      </div>
    </div>
  );
};
