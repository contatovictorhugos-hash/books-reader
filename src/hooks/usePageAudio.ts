'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  extractVisiblePageText,
  getRankedVoices,
  getSavedVoiceUri,
  pauseSpeech,
  saveVoiceUri,
  splitIntoSpeechChunks,
  startSpeechChunkSession,
  stopSpeech,
} from '@/lib/selection';
import type { BookLanguage } from '@/types/reader';

export type TtsRate = 0.75 | 1 | 1.25;

export function usePageAudio(
  bookLang: BookLanguage,
  articleRef: React.RefObject<HTMLElement | null>
) {
  const [ttsOpen, setTtsOpen] = useState(false);
  const [ttsPlaying, setTtsPlaying] = useState(false);
  const [ttsPaused, setTtsPaused] = useState(false);
  const [ttsRate, setTtsRate] = useState<TtsRate>(1);
  const [ttsVoices, setTtsVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [ttsVoiceUri, setTtsVoiceUri] = useState<string>('');
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);
  const [ttsChunkProgress, setTtsChunkProgress] = useState({ current: 0, total: 0 });

  const ttsChunksRef = useRef<string[]>([]);
  const ttsChunkIndexRef = useRef(0);

  const stopPageAudio = useCallback(() => {
    stopSpeech();
    ttsChunksRef.current = [];
    ttsChunkIndexRef.current = 0;
    setTtsPlaying(false);
    setTtsPaused(false);
    setVoiceMenuOpen(false);
    setTtsChunkProgress({ current: 0, total: 0 });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const refreshVoices = () => {
      const ranked = getRankedVoices(bookLang);
      setTtsVoices(ranked);
      const saved = getSavedVoiceUri(bookLang);
      if (saved && ranked.some((v) => v.voiceURI === saved)) {
        setTtsVoiceUri(saved);
      } else if (ranked.length > 0) {
        setTtsVoiceUri(ranked[0].voiceURI);
      } else {
        setTtsVoiceUri('');
      }
    };
    refreshVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', refreshVoices);
    };
  }, [bookLang]);

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  const startChunkPlayback = useCallback(
    (
      chunks: string[],
      startIndex: number,
      rate: TtsRate,
      voiceUriOverride?: string
    ) => {
      if (chunks.length === 0) return;
      ttsChunksRef.current = chunks;
      ttsChunkIndexRef.current = Math.max(0, Math.min(startIndex, chunks.length - 1));
      setTtsOpen(true);
      setTtsPlaying(true);
      setTtsPaused(false);
      setTtsChunkProgress({
        current: ttsChunkIndexRef.current + 1,
        total: chunks.length,
      });

      startSpeechChunkSession({
        chunks,
        startIndex: ttsChunkIndexRef.current,
        lang: bookLang,
        rate,
        voiceUri: voiceUriOverride ?? ttsVoiceUri,
        onChunkStart: (idx) => {
          ttsChunkIndexRef.current = idx;
          setTtsChunkProgress({ current: idx + 1, total: chunks.length });
        },
        onComplete: () => {
          ttsChunkIndexRef.current = 0;
          setTtsPlaying(false);
          setTtsPaused(false);
          setTtsChunkProgress({ current: 0, total: chunks.length });
        },
        onError: () => {
          setTtsPlaying(false);
          setTtsPaused(false);
        },
      });
    },
    [bookLang, ttsVoiceUri]
  );

  const playVisiblePageAudio = useCallback(
    (rateOverride?: TtsRate, voiceUriOverride?: string) => {
      const article = articleRef.current;
      const vp = article?.parentElement;
      if (!article || !vp) return;

      const text = extractVisiblePageText(article, vp);
      const chunks = splitIntoSpeechChunks(text);
      if (chunks.length === 0) return;

      startChunkPlayback(chunks, 0, rateOverride ?? ttsRate, voiceUriOverride);
    },
    [articleRef, startChunkPlayback, ttsRate]
  );

  const handleRateChange = useCallback(
    (nextRate: TtsRate) => {
      setTtsRate(nextRate);
      if (ttsPlaying && !ttsPaused && ttsChunksRef.current.length > 0) {
        startChunkPlayback(ttsChunksRef.current, ttsChunkIndexRef.current, nextRate);
      }
    },
    [ttsPlaying, ttsPaused, startChunkPlayback]
  );

  const handleVoiceChange = useCallback(
    (nextUri: string) => {
      setTtsVoiceUri(nextUri);
      saveVoiceUri(bookLang, nextUri);
      setVoiceMenuOpen(false);
      if (ttsPlaying && !ttsPaused && ttsChunksRef.current.length > 0) {
        startChunkPlayback(
          ttsChunksRef.current,
          ttsChunkIndexRef.current,
          ttsRate,
          nextUri
        );
      }
    },
    [bookLang, ttsPlaying, ttsPaused, ttsRate, startChunkPlayback]
  );

  const handleTogglePlayPause = useCallback(() => {
    if (!ttsPlaying) {
      if (ttsChunksRef.current.length > 0 && ttsChunkIndexRef.current > 0) {
        startChunkPlayback(ttsChunksRef.current, ttsChunkIndexRef.current, ttsRate);
      } else {
        playVisiblePageAudio();
      }
      return;
    }

    if (ttsPaused) {
      startChunkPlayback(ttsChunksRef.current, ttsChunkIndexRef.current, ttsRate);
    } else {
      pauseSpeech();
      setTtsPaused(true);
    }
  }, [ttsPlaying, ttsPaused, ttsRate, startChunkPlayback, playVisiblePageAudio]);

  return {
    ttsOpen,
    setTtsOpen,
    ttsPlaying,
    ttsPaused,
    ttsRate,
    ttsVoices,
    ttsVoiceUri,
    voiceMenuOpen,
    setVoiceMenuOpen,
    ttsChunkProgress,
    stopPageAudio,
    playVisiblePageAudio,
    handleRateChange,
    handleVoiceChange,
    handleTogglePlayPause,
  };
}
