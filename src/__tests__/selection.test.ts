import { describe, expect, it } from 'vitest';
import {
  formatVoiceLabel,
  scoreVoice,
  splitIntoSpeechChunks,
} from '@/lib/selection';

function mockVoice(overrides: Partial<SpeechSynthesisVoice>): SpeechSynthesisVoice {
  return {
    default: false,
    lang: 'en-US',
    localService: true,
    name: 'Generic Voice',
    voiceURI: 'generic',
    ...overrides,
  };
}

describe('selection TTS helpers', () => {
  it('splits paragraphs into sentence chunks and breaks overly long sentences', () => {
    const text =
      'First sentence here. Second sentence follows! Is this a question? ' +
      'A very long sentence, with multiple clauses; carefully arranged—so that browsers never freeze after fifteen seconds of continuous narration, keeping every clause comfortably sized, rhythmic, and clear for learners.';
    const chunks = splitIntoSpeechChunks(text);
    expect(chunks.length).toBeGreaterThanOrEqual(4);
    expect(chunks[0]).toBe('First sentence here.');
    expect(chunks[1]).toBe('Second sentence follows!');
    expect(chunks[2]).toBe('Is this a question?');
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(260);
    }
  });

  it('returns empty array for whitespace-only input', () => {
    expect(splitIntoSpeechChunks('   \n\t  ')).toEqual([]);
  });

  it('ranks Neural/Enhanced voices above robotic/compact ones', () => {
    const natural = mockVoice({
      name: 'Microsoft Aria Online (Natural) - English (United States)',
      lang: 'en-US',
      localService: false,
    });
    const enhanced = mockVoice({
      name: 'Ava (Enhanced)',
      lang: 'en-US',
      localService: true,
    });
    const robotic = mockVoice({
      name: 'Zarvox',
      lang: 'en-US',
      localService: true,
    });
    const wrongLang = mockVoice({
      name: 'French Voice',
      lang: 'fr-FR',
    });

    expect(scoreVoice(natural, 'en')).toBeGreaterThan(scoreVoice(enhanced, 'en'));
    expect(scoreVoice(enhanced, 'en')).toBeGreaterThan(scoreVoice(robotic, 'en'));
    expect(scoreVoice(wrongLang, 'en')).toBe(-1);
  });

  it('formats long browser voice names cleanly', () => {
    const v = mockVoice({
      name: 'Microsoft Aria Online (Natural) - English (United States)',
    });
    expect(formatVoiceLabel(v)).toBe('Aria · Natural');
  });

  it('ranks Portuguese Natural/Enhanced voices above generic ones', () => {
    const ptNatural = mockVoice({
      name: 'Microsoft Francisca Online (Natural) - Portuguese (Brazil)',
      lang: 'pt-BR',
      localService: false,
    });
    const ptCompact = mockVoice({
      name: 'Luciana Compact',
      lang: 'pt-BR',
      localService: true,
    });
    expect(scoreVoice(ptNatural, 'pt')).toBeGreaterThan(scoreVoice(ptCompact, 'pt'));
    expect(scoreVoice(ptNatural, 'en')).toBe(-1);
  });
});
