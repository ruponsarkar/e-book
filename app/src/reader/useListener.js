import { useCallback, useEffect, useRef, useState } from 'react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as SecureStore from 'expo-secure-store';
import { say, scriptFor, stopSpeaking } from './speech';

const PREFS_KEY = 'listen.prefs';
const DEFAULTS = { lang: 'en', speed: 1, answers: true, voice: { en: null, as: null } };

export function useListenPrefs() {
  const [prefs, setPrefs] = useState(DEFAULTS);
  useEffect(() => {
    SecureStore.getItemAsync(PREFS_KEY)
      .then((s) => s && setPrefs({ ...DEFAULTS, ...JSON.parse(s) }))
      .catch(() => {});
  }, []);
  const update = useCallback((patch) => {
    setPrefs((p) => {
      const next = { ...p, ...patch, voice: { ...p.voice, ...(patch.voice || {}) } };
      SecureStore.setItemAsync(PREFS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);
  return [prefs, update];
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Plays questions one after another. Every start/skip/stop bumps a run id, so an
// older run notices it has been replaced and quietly ends.
export function useListener(questions, { onError } = {}) {
  const [state, setState] = useState({ active: false, playing: false, index: 0, done: false });
  const run = useRef(0);
  const config = useRef(null); // { lang, speed, withAnswer, voices: { en, as } }
  const errorRef = useRef(onError);
  errorRef.current = onError;

  const playFrom = useCallback(
    async (index, cfg) => {
      if (cfg) config.current = cfg;
      const c = config.current;
      if (!c || !questions.length) return;
      const start = Math.max(0, Math.min(questions.length - 1, index));
      const id = ++run.current;
      stopSpeaking();
      setState({ active: true, playing: true, index: start, done: false });
      await wait(150); // lets the engine finish stopping the previous line

      for (let i = start; i < questions.length; i++) {
        if (id !== run.current) return;
        setState((s) => ({ ...s, index: i }));
        for (const p of scriptFor(questions[i], { lang: c.lang, withAnswer: c.withAnswer })) {
          if (id !== run.current) return;
          const ok = await say(p.text, { voice: c.voices[p.lang], lang: p.lang, speed: c.speed });
          if (id !== run.current) return;
          if (!ok) {
            run.current++;
            setState((s) => ({ ...s, playing: false }));
            errorRef.current?.(p.lang);
            return;
          }
          await wait(p.pause / c.speed);
        }
      }
      if (id === run.current) setState((s) => ({ ...s, playing: false, done: true }));
    },
    [questions]
  );

  const pause = useCallback(() => {
    run.current++;
    stopSpeaking();
    setState((s) => ({ ...s, playing: false }));
  }, []);

  const close = useCallback(() => {
    run.current++;
    stopSpeaking();
    setState({ active: false, playing: false, index: 0, done: false });
  }, []);

  // Resume starts the current question again from its number, which sounds natural.
  const resume = useCallback(() => playFrom(state.done ? 0 : state.index), [playFrom, state.index, state.done]);
  const skip = useCallback((d) => playFrom(state.index + d), [playFrom, state.index]);

  useEffect(() => {
    if (!state.playing) return undefined;
    activateKeepAwakeAsync('listen').catch(() => {});
    return () => {
      Promise.resolve(deactivateKeepAwake('listen')).catch(() => {});
    };
  }, [state.playing]);

  // Leaving the chapter stops the voice.
  useEffect(
    () => () => {
      run.current++;
      stopSpeaking();
    },
    []
  );

  return { ...state, playFrom, pause, resume, skip, close };
}
