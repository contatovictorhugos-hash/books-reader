'use client';

import { Pause, Play, Square } from 'lucide-react';
import { formatVoiceLabel } from '@/lib/selection';
import type { TtsRate } from '@/hooks/usePageAudio';
import type { BookLanguage } from '@/types/reader';

interface ReaderTtsBarProps {
  bookLang: BookLanguage;
  ttsPlaying: boolean;
  ttsPaused: boolean;
  ttsRate: TtsRate;
  ttsVoices: SpeechSynthesisVoice[];
  ttsVoiceUri: string;
  voiceMenuOpen: boolean;
  chunkProgress: { current: number; total: number };
  onTogglePlayPause: () => void;
  onStop: () => void;
  onRateChange: (rate: TtsRate) => void;
  onToggleVoiceMenu: () => void;
  onVoiceChange: (uri: string) => void;
}

export function ReaderTtsBar({
  bookLang,
  ttsPlaying,
  ttsPaused,
  ttsRate,
  ttsVoices,
  ttsVoiceUri,
  voiceMenuOpen,
  chunkProgress,
  onTogglePlayPause,
  onStop,
  onRateChange,
  onToggleVoiceMenu,
  onVoiceChange,
}: ReaderTtsBarProps) {
  const activeVoice = ttsVoices.find((v) => v.voiceURI === ttsVoiceUri);

  return (
    <div
      role="region"
      aria-label="Audio playback controls"
      className="animate-popover-in absolute bottom-3 left-1/2 z-20 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-1.5 rounded-full border px-3 py-1.5 backdrop-blur-md sm:gap-2"
      style={{
        borderColor: 'var(--border-strong)',
        backgroundColor: 'color-mix(in srgb, var(--surface) 96%, transparent)',
        boxShadow: 'var(--shadow-lg)',
      }}
    >
      <button
        type="button"
        onClick={onTogglePlayPause}
        aria-label={ttsPlaying && !ttsPaused ? 'Pause audio' : 'Play audio'}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full cursor-pointer"
        style={{ backgroundColor: 'var(--accent)', color: '#FCFBF8' }}
      >
        {ttsPlaying && !ttsPaused ? (
          <Pause className="h-3.5 w-3.5" />
        ) : (
          <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />
        )}
      </button>

      <button
        type="button"
        onClick={onStop}
        aria-label="Stop audio"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border cursor-pointer hover:opacity-80"
        style={{ borderColor: 'var(--border)', color: 'var(--ink-soft)' }}
      >
        <Square className="h-3 w-3" />
      </button>

      {chunkProgress.total > 1 && (
        <span
          className="hidden text-[10px] font-medium tabular-nums sm:inline"
          style={{ color: 'var(--muted)' }}
        >
          {chunkProgress.current}/{chunkProgress.total}
        </span>
      )}

      <div className="mx-0.5 h-4 w-[1px] shrink-0" style={{ backgroundColor: 'var(--border)' }} />

      <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Playback speed">
        {([0.75, 1, 1.25] as const).map((rate) => (
          <button
            key={rate}
            type="button"
            aria-pressed={ttsRate === rate}
            onClick={() => onRateChange(rate)}
            aria-label={`Set playback speed to ${rate}x`}
            className="rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums cursor-pointer"
            style={{
              backgroundColor: ttsRate === rate ? 'var(--surface-subtle)' : 'transparent',
              color: ttsRate === rate ? 'var(--ink)' : 'var(--muted)',
            }}
          >
            {rate}x
          </button>
        ))}
      </div>

      {ttsVoices.length > 0 && (
        <>
          <div className="mx-0.5 h-4 w-[1px] shrink-0" style={{ backgroundColor: 'var(--border)' }} />
          <div className="relative shrink-0">
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={voiceMenuOpen}
              onClick={onToggleVoiceMenu}
              aria-label="Choose reading voice"
              title="Choose reading voice"
              className="max-w-[96px] truncate rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors hover:border-[var(--accent)] cursor-pointer sm:max-w-[130px]"
              style={{
                borderColor: voiceMenuOpen ? 'var(--accent)' : 'var(--border)',
                backgroundColor: 'var(--bg)',
                color: 'var(--ink-soft)',
              }}
            >
              {activeVoice ? formatVoiceLabel(activeVoice) : 'Voice'}
            </button>

            {voiceMenuOpen && (
              <div
                role="listbox"
                aria-label="Available voices"
                className="animate-popover-in absolute bottom-9 right-0 z-30 max-h-64 w-64 overflow-y-auto rounded-2xl border p-1.5"
                style={{
                  borderColor: 'var(--border-strong)',
                  backgroundColor: 'var(--surface)',
                  boxShadow: 'var(--shadow-lg)',
                }}
              >
                <p
                  className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-[0.16em]"
                  style={{ color: 'var(--muted)' }}
                >
                  Browser voices ({bookLang.toUpperCase()})
                </p>
                {ttsVoices.slice(0, 14).map((voice) => {
                  const selected = voice.voiceURI === ttsVoiceUri;
                  return (
                    <button
                      key={voice.voiceURI}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => onVoiceChange(voice.voiceURI)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-[var(--surface-subtle)] cursor-pointer"
                      style={{
                        backgroundColor: selected ? 'var(--accent-soft)' : 'transparent',
                        color: selected ? 'var(--accent)' : 'var(--ink)',
                      }}
                    >
                      <span className="truncate font-medium">
                        {formatVoiceLabel(voice)}
                      </span>
                      <span className="shrink-0 text-[10px] opacity-65">
                        {voice.lang}
                      </span>
                    </button>
                  );
                })}
                <div
                  className="mt-1 space-y-1 border-t px-2.5 pb-1 pt-2 text-[10px] leading-snug"
                  style={{ borderColor: 'var(--border)', color: 'var(--muted)' }}
                >
                  <p>
                    <strong style={{ color: 'var(--ink-soft)' }}>Better voices:</strong>{' '}
                    Microsoft Edge includes free Natural cloud voices.
                  </p>
                  <p>
                    On macOS, download Enhanced/Premium voices in System Settings → Accessibility → Spoken Content.
                  </p>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
