import React, { useState } from 'react';
import {
  Bell,
  BellOff,
  GitFork,
  ListPlus,
  Lock,
  Play,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  Vibrate,
  Volume2,
  X,
} from 'lucide-react';
import type {
  PermissionPolicy,
  ReasoningEffort,
  RemoteAgentSession,
} from '../../hooks/useRemoteBridge';
import { MOBILE_MODEL_PRESETS } from '../../engine/mobile_control_helpers';

interface MobileSessionSettingsDrawerProps {
  open: boolean;
  session: RemoteAgentSession | null;
  accentBg: string;
  alertsEnabled: boolean;
  notificationPermission: string;
  hapticsEnabled: boolean;
  soundEnabled: boolean;
  wakeLockEnabled: boolean;
  wakeLockActive: boolean;
  wakeLockSupported: boolean;
  voiceLang: 'ru-RU' | 'en-US';
  onChangeVoiceLang: (lang: 'ru-RU' | 'en-US') => void;
  onClose: () => void;
  onUpdateSession: (patch: {
    model?: string;
    reasoningEffort?: ReasoningEffort;
    permissionPolicy?: PermissionPolicy;
    customRules?: string;
  }) => Promise<void>;
  onEnqueuePrompt: (prompt: string) => Promise<void>;
  onRemoveQueued: (index: number) => Promise<void>;
  onClearQueue: () => Promise<void>;
  onRunQueuedNow: (prompt: string) => Promise<void>;
  onFork: () => Promise<void>;
  onClearSession: () => Promise<void>;
  onDeleteSession: () => Promise<void>;
  onToggleAlerts: () => Promise<void>;
  onToggleHaptics: () => void;
  onToggleSound: () => void;
  onToggleWakeLock: () => void;
}

export const MobileSessionSettingsDrawer: React.FC<MobileSessionSettingsDrawerProps> = ({
  open,
  session,
  accentBg,
  alertsEnabled,
  notificationPermission,
  hapticsEnabled,
  soundEnabled,
  wakeLockEnabled,
  wakeLockActive,
  wakeLockSupported,
  voiceLang,
  onChangeVoiceLang,
  onClose,
  onUpdateSession,
  onEnqueuePrompt,
  onRemoveQueued,
  onClearQueue,
  onRunQueuedNow,
  onFork,
  onClearSession,
  onDeleteSession,
  onToggleAlerts,
  onToggleHaptics,
  onToggleSound,
  onToggleWakeLock,
}) => {
  const [queueDraft, setQueueDraft] = useState('');
  const [rulesDraft, setRulesDraft] = useState('');
  const [rulesLoadedFor, setRulesLoadedFor] = useState<string>('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  if (!open || !session) return null;

  if (rulesLoadedFor !== session.id) {
    setRulesLoadedFor(session.id);
    setRulesDraft(session.customRules || '');
  }

  const flash = (msg: string) => {
    setSavedNotice(msg);
    window.setTimeout(() => setSavedNotice(null), 1600);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-3">
      <div className="w-full max-w-xl max-h-[88dvh] rounded-t-2xl sm:rounded-2xl bg-[#0E131F] border border-slate-700 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-4 h-4 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">Настройки сессии</div>
              <div className="text-[10px] font-mono text-slate-400 truncate">
                {session.coder} · {session.model}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть настройки сессии"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 text-xs">
          {savedNotice && (
            <div className="px-3 py-1.5 rounded-lg bg-emerald-950/60 border border-emerald-800/70 text-emerald-200 font-mono text-[11px]">
              {savedNotice}
            </div>
          )}

          {/* Effort & Permission Policy */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">Глубина рассуждений (Effort)</div>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-950 border border-slate-800">
                {(['low', 'medium', 'high'] as ReasoningEffort[]).map((eff) => (
                  <button
                    key={eff}
                    type="button"
                    onClick={async () => {
                      await onUpdateSession({ reasoningEffort: eff });
                      flash(`Усилие: ${eff}`);
                    }}
                    className={`py-1.5 rounded text-[11px] font-mono uppercase ${
                      session.reasoningEffort === eff ? `${accentBg} text-white` : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {eff}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-300">Политика прав (HITL)</div>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-slate-950 border border-slate-800">
                {(
                  [
                    { id: 'ask_hitl', label: 'HITL' },
                    { id: 'auto_read', label: 'Read+' },
                    { id: 'read_only', label: 'RO' },
                  ] as Array<{ id: PermissionPolicy; label: string }>
                ).map((pol) => (
                  <button
                    key={pol.id}
                    type="button"
                    onClick={async () => {
                      await onUpdateSession({ permissionPolicy: pol.id });
                      flash(`Политика: ${pol.label}`);
                    }}
                    className={`py-1.5 rounded text-[11px] font-mono ${
                      session.permissionPolicy === pol.id ? `${accentBg} text-white` : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {pol.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Model Preset Switcher */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">Модель сессии</div>
            <div className="grid grid-cols-1 gap-1.5">
              {MOBILE_MODEL_PRESETS.map((m) => {
                const active = session.model === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={async () => {
                      await onUpdateSession({ model: m.id });
                      flash(`Модель: ${m.label}`);
                    }}
                    className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-2 text-left ${
                      active
                        ? 'bg-blue-950/50 border-blue-500 text-white'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="truncate font-mono text-[11px]">{m.label}</span>
                    <span className="text-[10px] font-mono text-slate-400 shrink-0">{m.tag}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Prompt Queue (inspired by Hapi / Happy Coder async steering) */}
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
                <ListPlus className="w-3.5 h-3.5 text-cyan-400" />
                <span>Очередь промптов ({session.promptQueue.length})</span>
              </div>
              {session.promptQueue.length > 0 && (
                <button
                  type="button"
                  onClick={() => void onClearQueue()}
                  className="text-[10px] font-mono text-rose-400 hover:underline"
                >
                  Очистить
                </button>
              )}
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!queueDraft.trim()) return;
                await onEnqueuePrompt(queueDraft.trim());
                setQueueDraft('');
                flash('Добавлено в очередь.');
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={queueDraft}
                onChange={(e) => setQueueDraft(e.target.value)}
                placeholder="Следующая задача после завершения..."
                className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                className={`shrink-0 px-3 py-2 rounded-lg text-xs font-medium text-white ${accentBg}`}
              >
                +
              </button>
            </form>
            {session.promptQueue.length > 0 && (
              <div className="space-y-1">
                {session.promptQueue.map((qp, idx) => (
                  <div
                    key={`${idx}-${qp.slice(0, 12)}`}
                    className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 flex items-center justify-between gap-2"
                  >
                    <span className="truncate text-[11px] text-slate-200">
                      {idx + 1}. {qp}
                    </span>
                    <div className="shrink-0 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void onRunQueuedNow(qp)}
                        aria-label="Запустить сейчас"
                        className="p-1 rounded bg-emerald-600/80 text-white shrink-0"
                      >
                        <Play className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onRemoveQueued(idx)}
                        aria-label={`Удалить пункт ${idx + 1} из очереди`}
                        className="p-1 rounded bg-slate-800 text-slate-400 hover:text-rose-400 shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Mobile Alerts & Wake Lock (inspired by OpenCode Notify & VibeTunnel) */}
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
            <div className="text-[11px] font-semibold text-white flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
              <span>Уведомления и экран телефона</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void onToggleAlerts()}
                className={`p-2 rounded-lg border flex items-center gap-2 text-left text-[11px] ${
                  alertsEnabled
                    ? 'bg-emerald-950/50 border-emerald-700 text-emerald-200'
                    : 'bg-slate-900 border-slate-800 text-slate-300'
                }`}
              >
                {alertsEnabled ? <Bell className="w-3.5 h-3.5 shrink-0" /> : <BellOff className="w-3.5 h-3.5 shrink-0" />}
                <span className="truncate">
                  Пуш {notificationPermission === 'granted' ? (alertsEnabled ? 'вкл' : 'выкл') : 'запросить'}
                </span>
              </button>
              <button
                type="button"
                onClick={onToggleHaptics}
                className={`p-2 rounded-lg border flex items-center gap-2 text-left text-[11px] ${
                  hapticsEnabled
                    ? 'bg-blue-950/50 border-blue-700 text-blue-200'
                    : 'bg-slate-900 border-slate-800 text-slate-300'
                }`}
              >
                <Vibrate className="w-3.5 h-3.5 shrink-0" />
                <span>Вибрация {hapticsEnabled ? 'вкл' : 'выкл'}</span>
              </button>
              <button
                type="button"
                onClick={onToggleSound}
                className={`p-2 rounded-lg border flex items-center gap-2 text-left text-[11px] ${
                  soundEnabled
                    ? 'bg-indigo-950/50 border-indigo-700 text-indigo-200'
                    : 'bg-slate-900 border-slate-800 text-slate-300'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
                <span>Звук {soundEnabled ? 'вкл' : 'выкл'}</span>
              </button>
              <button
                type="button"
                disabled={!wakeLockSupported}
                onClick={onToggleWakeLock}
                className={`p-2 rounded-lg border flex items-center gap-2 text-left text-[11px] disabled:opacity-50 ${
                  wakeLockEnabled && wakeLockActive
                    ? 'bg-amber-950/50 border-amber-700 text-amber-200'
                    : 'bg-slate-900 border-slate-800 text-slate-300'
                }`}
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {!wakeLockSupported ? 'WakeLock н/д' : wakeLockEnabled ? 'Экран не гаснет' : 'WakeLock выкл'}
                </span>
              </button>
            </div>
            <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">Язык голосовой диктовки</span>
              <div className="inline-flex p-0.5 rounded bg-slate-900 border border-slate-800">
                {(['ru-RU', 'en-US'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => {
                      onChangeVoiceLang(lang);
                      flash(`Голос: ${lang}`);
                    }}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                      voiceLang === lang ? `${accentBg} text-white` : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {lang === 'ru-RU' ? 'RU' : 'EN'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Custom Rules */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-300">Инструкции сессии (System Rules)</div>
            <textarea
              rows={2}
              value={rulesDraft}
              onChange={(e) => setRulesDraft(e.target.value)}
              placeholder="Например: Отвечай кратко, не меняй package.json..."
              className="w-full px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={async () => {
                await onUpdateSession({ customRules: rulesDraft });
                flash('Правила сохранены.');
              }}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-medium"
            >
              Сохранить правила
            </button>
          </div>

          {/* Session Danger / Lifecycle Actions */}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={async () => {
                await onFork();
                onClose();
              }}
              className="py-2 rounded-lg bg-slate-900 border border-slate-700 text-indigo-300 text-[11px] flex items-center justify-center gap-1"
            >
              <GitFork className="w-3.5 h-3.5" />
              Ветка
            </button>
            <button
              type="button"
              onClick={async () => {
                await onClearSession();
                flash('История очищена.');
              }}
              className="py-2 rounded-lg bg-slate-900 border border-slate-700 text-amber-300 text-[11px]"
            >
              Очистить
            </button>
            <button
              type="button"
              onClick={async () => {
                await onDeleteSession();
                onClose();
              }}
              className="py-2 rounded-lg bg-red-950/40 border border-red-800/70 text-red-300 text-[11px] flex items-center justify-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Удалить
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
