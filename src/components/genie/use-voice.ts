'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

/** The parts of the Web Speech API used here. TypeScript's DOM types leave out the prefixed constructor. */
interface Recognition extends EventTarget {
  lang: string;
  interimResults: boolean;
  onresult:
    | ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type RecognitionConstructor = new () => Recognition;

function recognitionConstructor(): RecognitionConstructor | undefined {
  const scope = window as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

export type VoiceLanguage = 'en-IN' | 'hi-IN';

const ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone access is blocked. Allow it in your browser to talk to Genie.',
  'service-not-allowed': 'This browser does not allow speech recognition here.',
  'audio-capture': 'No microphone was found.',
  network: 'Speech recognition needs a connection.',
};

const never = () => () => {};

/** Speech in and out, using the browser's own engine. No audio passes through Twiggy's servers. */
export function useVoice(options: {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
}) {
  const supported = useSyncExternalStore(
    never,
    () => recognitionConstructor() !== undefined,
    () => false,
  );
  const [listening, setListening] = useState(false);
  const [language, setLanguage] = useState<VoiceLanguage>('en-IN');
  const recognition = useRef<Recognition | null>(null);
  const handlers = useRef(options);
  useEffect(() => {
    handlers.current = options;
  });

  useEffect(
    () => () => {
      recognition.current?.abort();
      window.speechSynthesis?.cancel();
    },
    [],
  );

  const listen = useCallback(() => {
    const Constructor = recognitionConstructor();
    if (!Constructor) return;
    window.speechSynthesis?.cancel();
    const session = new Constructor();
    let heard = '';
    session.lang = language;
    session.interimResults = true;
    session.onresult = ({ results }) => {
      heard = Array.from(results, (result) => result[0]?.transcript ?? '').join('');
      handlers.current.onInterim(heard);
    };
    session.onerror = ({ error }) => {
      const message = ERRORS[error];
      if (message) handlers.current.onError(message);
    };
    session.onend = () => {
      setListening(false);
      if (heard.trim()) handlers.current.onFinal(heard.trim());
    };
    recognition.current = session;
    session.start();
    setListening(true);
  }, [language]);

  const stop = useCallback(() => recognition.current?.stop(), []);

  const speak = useCallback(
    (text: string) => {
      if (!window.speechSynthesis) return;
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = /\p{Script=Devanagari}/u.test(text) ? 'hi-IN' : language;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(utterance);
    },
    [language],
  );

  return { supported, listening, language, setLanguage, listen, stop, speak };
}
