import { useCallback, useEffect, useRef, useState } from 'react';
import { formatNotificationSummary } from '../../engine/mobile_control_helpers';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function useMobileVoiceDictation(onTranscript: (text: string, isFinal: boolean) => void) {
  const [supported] = useState<boolean>(() => Boolean(getSpeechRecognitionCtor()));
  const [listening, setListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState<'ru-RU' | 'en-US'>('ru-RU');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const stop = useCallback(() => {
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    setListening(false);
  }, []);

  const toggle = useCallback(() => {
    setVoiceError(null);
    if (listening) {
      stop();
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceError('Голосовой ввод не поддерживается в этом браузере. Используйте клавиатурную диктовку.');
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = voiceLang;
      rec.interimResults = true;
      rec.continuous = false;
      rec.onresult = (ev) => {
        let finalText = '';
        let interimText = '';
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const res = ev.results[i];
          const txt = res[0]?.transcript ?? '';
          if (res.isFinal) finalText += txt;
          else interimText += txt;
        }
        if (finalText.trim()) {
          onTranscriptRef.current(finalText.trim(), true);
        } else if (interimText.trim()) {
          onTranscriptRef.current(interimText.trim(), false);
        }
      };
      rec.onerror = (ev) => {
        setVoiceError(
          ev.error === 'not-allowed'
            ? 'Доступ к микрофону запрещён в браузере.'
            : `Ошибка диктовки: ${ev.error || 'unknown'}`,
        );
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
        recRef.current = null;
      };
      recRef.current = rec;
      rec.start();
      setListening(true);
      triggerHaptic([20]);
    } catch (err) {
      setVoiceError(`Не удалось запустить микрофон: ${(err as Error).message}`);
      setListening(false);
    }
  }, [listening, stop, voiceLang]);

  useEffect(() => {
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  return {
    supported,
    listening,
    voiceLang,
    setVoiceLang,
    voiceError,
    setVoiceError,
    toggle,
    stop,
  };
}

export function useMobileTts() {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const stop = useCallback(() => {
    if (!supported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
    setSpeakingId(null);
  }, [supported]);

  const speak = useCallback(
    (id: string, text: string) => {
      if (!supported || !text.trim()) return;
      if (speakingId === id) {
        stop();
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const cleaned = text.replace(/[`*_#>-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 800);
        const utter = new SpeechSynthesisUtterance(cleaned);
        utter.lang = /[а-яё]/i.test(cleaned) ? 'ru-RU' : 'en-US';
        utter.rate = 1.05;
        utter.onend = () => setSpeakingId(null);
        utter.onerror = () => setSpeakingId(null);
        setSpeakingId(id);
        window.speechSynthesis.speak(utter);
      } catch {
        setSpeakingId(null);
      }
    },
    [speakingId, stop, supported],
  );

  useEffect(() => stop, [stop]);

  return { supported, speakingId, speak, stop };
}

export function triggerHaptic(pattern: number[] = [25]) {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if ('userActivation' in navigator && !navigator.userActivation.hasBeenActive) return;
    navigator.vibrate(pattern);
  } catch {
    // ignore
  }
}

export function playAlertChime(kind: 'done' | 'hitl' = 'done') {
  try {
    if (typeof navigator !== 'undefined' && 'userActivation' in navigator && !navigator.userActivation.hasBeenActive) {
      return;
    }
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    const now = ctx.currentTime;
    if (kind === 'hitl') {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.setValueAtTime(660, now + 0.1);
    } else {
      osc.frequency.setValueAtTime(587, now);
      osc.frequency.setValueAtTime(880, now + 0.08);
    }
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.start(now);
    osc.stop(now + 0.3);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 400);
  } catch {
    // ignore
  }
}

export async function requestMobileNotificationPermission(): Promise<'granted' | 'denied' | 'default' | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function fireMobileNotification(title: string, body: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const safe = formatNotificationSummary(title, body);
    new Notification(safe.title, {
      body: safe.body,
      icon: '/pwa-192x192.png',
      tag: safe.title,
    });
  } catch {
    // ignore (e.g. mobile SW-only notification environments)
  }
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export function useMobileWakeLock(enabled: boolean) {
  const [active, setActive] = useState(false);
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;

    const release = async () => {
      if (sentinelRef.current) {
        try {
          await sentinelRef.current.release();
        } catch {
          // ignore
        }
        sentinelRef.current = null;
      }
      if (!cancelled) setActive(false);
    };

    const acquire = async () => {
      if (!enabled) {
        await release();
        return;
      }
      try {
        const wl = (navigator as unknown as { wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> } }).wakeLock;
        const sent = await wl.request('screen');
        if (cancelled) {
          await sent.release();
          return;
        }
        sentinelRef.current = sent;
        setActive(true);
      } catch {
        if (!cancelled) setActive(false);
      }
    };

    void acquire();

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && enabled) {
        void acquire();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      void release();
    };
  }, [enabled, supported]);

  return { supported, active };
}
