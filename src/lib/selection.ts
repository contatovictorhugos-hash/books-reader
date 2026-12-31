export interface SelectedLookup {
  text: string;
  isPhrase: boolean;
  rect: DOMRect;
  contextSentence: string;
}

const WORD_CHAR_RE = /[A-Za-zÀ-ÖØ-öø-ÿ'’-]/;
const HAS_LETTER_RE = /[A-Za-zÀ-ÖØ-öø-ÿ]/;
const BLOCK_TAGS = new Set(['P', 'LI', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TD', 'TH', 'DIV', 'FIGCAPTION']);

function getClosestBlock(node: Node | null, boundary: HTMLElement): HTMLElement | null {
  let current: Node | null = node;
  while (current && current !== boundary) {
    if (current.nodeType === Node.ELEMENT_NODE) {
      const el = current as HTMLElement;
      if (BLOCK_TAGS.has(el.tagName)) return el;
    }
    current = current.parentNode;
  }
  return boundary;
}

function extractSentenceAround(blockText: string, needle: string): string {
  const cleanBlock = blockText.replace(/\s+/g, ' ').trim();
  if (!cleanBlock) return needle;
  if (cleanBlock.length <= 260) return cleanBlock;

  const lowerBlock = cleanBlock.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  const idx = lowerBlock.indexOf(lowerNeedle);
  if (idx === -1) return cleanBlock.slice(0, 260).trim();

  let start = idx;
  while (start > 0 && idx - start < 140) {
    const ch = cleanBlock[start - 1];
    if ((ch === '.' || ch === '!' || ch === '?' || ch === '”' || ch === '"') && /\s/.test(cleanBlock[start] ?? '')) {
      break;
    }
    start--;
  }

  let end = idx + needle.length;
  while (end < cleanBlock.length && end - idx < 220) {
    const ch = cleanBlock[end];
    if (ch === '.' || ch === '!' || ch === '?') {
      end++;
      break;
    }
    end++;
  }

  const excerpt = cleanBlock.slice(start, end).trim();
  return excerpt.length > 280 ? `${excerpt.slice(0, 277).trim()}…` : excerpt;
}

function cleanTerm(raw: string): string {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,;:!?()[\]{}"“”'‘’—–-]+/, '')
    .replace(/[\s.,;:!?()[\]{}"“”'‘’—–-]+$/, '')
    .trim();
}

function getCaretRangeFromPoint(x: number, y: number): Range | null {
  if (typeof document.caretRangeFromPoint === 'function') {
    return document.caretRangeFromPoint(x, y);
  }
  const docWithPos = document as Document & {
    caretPositionFromPoint?: (px: number, py: number) => { offsetNode: Node; offset: number } | null;
  };
  if (typeof docWithPos.caretPositionFromPoint === 'function') {
    const pos = docWithPos.caretPositionFromPoint(x, y);
    if (!pos) return null;
    const range = document.createRange();
    range.setStart(pos.offsetNode, pos.offset);
    range.collapse(true);
    return range;
  }
  return null;
}

export function extractLookupFromMouseUp(
  event: MouseEvent,
  container: HTMLElement
): SelectedLookup | null {
  const target = event.target as HTMLElement | null;
  if (target?.closest('a, img, svg, button')) return null;

  // 1. Check active text selection first (words or multi-word phrases/expressions)
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    const inside =
      container.contains(range.startContainer) &&
      container.contains(range.endContainer);

    if (inside) {
      const text = cleanTerm(selection.toString());
      if (text && text.length <= 200 && HAS_LETTER_RE.test(text)) {
        const rects = range.getClientRects();
        const rect =
          rects.length > 0 ? rects[rects.length - 1] : range.getBoundingClientRect();
        const block = getClosestBlock(range.startContainer, container);
        const contextSentence = extractSentenceAround(block?.textContent ?? text, text);
        return {
          text,
          isPhrase: /\s/.test(text),
          rect,
          contextSentence,
        };
      }
      return null;
    }
  }

  // 2. Single-click word extraction via caret range
  const caret = getCaretRangeFromPoint(event.clientX, event.clientY);
  if (!caret || caret.startContainer.nodeType !== Node.TEXT_NODE) return null;
  if (!container.contains(caret.startContainer)) return null;

  const textNode = caret.startContainer as Text;
  const content = textNode.textContent ?? '';
  let offset = caret.startOffset;

  if (offset >= content.length) offset = content.length - 1;
  if (offset < 0) return null;

  if (!WORD_CHAR_RE.test(content[offset])) {
    if (offset > 0 && WORD_CHAR_RE.test(content[offset - 1])) {
      offset -= 1;
    } else {
      return null;
    }
  }

  let start = offset;
  while (start > 0 && WORD_CHAR_RE.test(content[start - 1])) {
    start--;
  }
  let end = offset + 1;
  while (end < content.length && WORD_CHAR_RE.test(content[end])) {
    end++;
  }

  while (start < end && /['’-]/.test(content[start])) start++;
  while (end > start && /['’-]/.test(content[end - 1])) end--;

  const word = content.slice(start, end).trim();
  if (!word || word.length > 48 || !HAS_LETTER_RE.test(word)) return null;

  const wordRange = document.createRange();
  wordRange.setStart(textNode, start);
  wordRange.setEnd(textNode, end);
  const rect = wordRange.getBoundingClientRect();

  if (
    event.clientX < rect.left - 8 ||
    event.clientX > rect.right + 8 ||
    event.clientY < rect.top - 8 ||
    event.clientY > rect.bottom + 8
  ) {
    return null;
  }

  const block = getClosestBlock(textNode, container);
  const contextSentence = extractSentenceAround(block?.textContent ?? word, word);

  return {
    text: word,
    isPhrase: false,
    rect,
    contextSentence,
  };
}

export function extractVisiblePageText(
  article: HTMLElement,
  viewport: HTMLElement
): string {
  const vp = viewport.getBoundingClientRect();
  const walker = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];

  let current = walker.nextNode();
  while (current) {
    const text = current.nodeValue?.trim();
    if (text) {
      const range = document.createRange();
      range.selectNodeContents(current);
      const rects = range.getClientRects();
      let visible = false;
      for (const r of Array.from(rects)) {
        if (r.width === 0 || r.height === 0) continue;
        const horizOverlap = r.right > vp.left + 4 && r.left < vp.right - 4;
        const vertOverlap = r.bottom > vp.top + 4 && r.top < vp.bottom - 4;
        if (horizOverlap && vertOverlap) {
          visible = true;
          break;
        }
      }
      if (visible) {
        parts.push(current.nodeValue ?? '');
      }
    }
    current = walker.nextNode();
  }

  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

// ---------- High-quality voice discovery & ranking ----------

const VOICE_PREF_KEY = 'index-tts-voice-uri';

export function getSavedVoiceUri(lang: 'en' | 'pt'): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(`${VOICE_PREF_KEY}:${lang}`) ?? '';
  } catch {
    return '';
  }
}

export function saveVoiceUri(lang: 'en' | 'pt', voiceUri: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (!voiceUri) {
      window.localStorage.removeItem(`${VOICE_PREF_KEY}:${lang}`);
    } else {
      window.localStorage.setItem(`${VOICE_PREF_KEY}:${lang}`, voiceUri);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function scoreVoice(voice: SpeechSynthesisVoice, lang: 'en' | 'pt'): number {
  const vLang = voice.lang.toLowerCase();
  const targetFull = lang === 'pt' ? 'pt-br' : 'en-us';
  const name = voice.name;
  let score = 0;

  // Language match
  if (vLang === targetFull) score += 40;
  else if (vLang.startsWith(lang === 'pt' ? 'pt' : 'en')) score += 25;
  else return -1;

  // Penalize classic novelty/robotic voices
  if (/espeak|albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|pipe|superstar|trinoids|whisper|wobble|zarvox|fred|ralph|junior|kathy|princess/i.test(name)) {
    score -= 100;
  }

  // Strongly prefer Neural / Natural / Premium / Enhanced voices
  if (/online \(natural\)|neural/i.test(name)) score += 90;
  if (/premium/i.test(name)) score += 80;
  if (/enhanced/i.test(name)) score += 65;
  if (/natural/i.test(name)) score += 60;
  if (/siri/i.test(name)) score += 55;
  if (/google us english|google uk english|google português/i.test(name)) score += 50;
  if (/(ava|zoe|allison|evan|nathan|nicky|aria|jenny|guy|andrew|emma|brian|sonia|ryan|daniel|karen|moira|tessa|serena|oliver|luciana|fernanda|francisca|antonio)/i.test(name)) {
    score += 30;
  }
  if (/samantha/i.test(name)) score += 18;
  if (/compact/i.test(name)) score -= 20;

  // Slight tie-breaker toward remote cloud voices (often neural in Chrome/Edge)
  if (!voice.localService) score += 12;

  return score;
}

export function getRankedVoices(lang: 'en' | 'pt'): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  const all = window.speechSynthesis.getVoices();
  return all
    .map((voice) => ({ voice, score: scoreVoice(voice, lang) }))
    .filter((item) => item.score >= 0)
    .sort((a, b) => b.score - a.score || a.voice.name.localeCompare(b.voice.name))
    .map((item) => item.voice);
}

export function pickBestVoice(
  lang: 'en' | 'pt',
  preferredUri?: string
): SpeechSynthesisVoice | null {
  const ranked = getRankedVoices(lang);
  if (ranked.length === 0) return null;
  const saved = preferredUri ?? getSavedVoiceUri(lang);
  if (saved) {
    const match = ranked.find((v) => v.voiceURI === saved);
    if (match) return match;
  }
  return ranked[0];
}

export function formatVoiceLabel(voice: SpeechSynthesisVoice): string {
  return voice.name
    .replace(/^Microsoft\s+/i, '')
    .replace(/\s+Online\s+\(Natural\)/i, ' · Natural')
    .replace(/\s+-\s+English\s+\([^)]+\)/i, '')
    .replace(/\s+-\s+Portuguese\s+\([^)]+\)/i, '')
    .trim();
}

export function speakEnglish(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.rate = 0.94;

  const preferred = pickBestVoice('en');
  if (preferred) {
    utterance.voice = preferred;
    utterance.lang = preferred.lang;
  }

  window.speechSynthesis.speak(utterance);
}

// ---------- Sentence-chunked TTS session manager ----------

export function splitIntoSpeechChunks(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  // Split by sentence terminators while keeping reasonable length for Chrome stability
  const rawSentences = clean
    .split(/(?<=[.!?…]["”’')\]]*)\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const sentence of rawSentences) {
    if (sentence.length <= 220) {
      chunks.push(sentence);
      continue;
    }
    // Split overly long sentences at commas/semicolons/em-dashes
    const parts = sentence.split(/(?<=[;:,—–])\s+/).map((p) => p.trim()).filter(Boolean);
    let buffer = '';
    for (const part of parts) {
      if (buffer && buffer.length + part.length + 1 > 220) {
        chunks.push(buffer);
        buffer = part;
      } else {
        buffer = buffer ? `${buffer} ${part}` : part;
      }
    }
    if (buffer) chunks.push(buffer);
  }
  return chunks.length > 0 ? chunks : [clean];
}

let activeSessionId = 0;

export function cancelSpeechSession(): void {
  activeSessionId += 1;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function startSpeechChunkSession(options: {
  chunks: string[];
  startIndex: number;
  lang: 'en' | 'pt';
  rate: number;
  voiceUri?: string;
  onChunkStart?: (index: number) => void;
  onComplete?: () => void;
  onError?: () => void;
}): number {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    options.onError?.();
    return activeSessionId;
  }

  const sessionId = ++activeSessionId;
  window.speechSynthesis.cancel();

  const { chunks, lang, rate, voiceUri } = options;
  let idx = Math.max(0, Math.min(options.startIndex, chunks.length));

  if (idx >= chunks.length) {
    options.onComplete?.();
    return sessionId;
  }

  const preferred = pickBestVoice(lang, voiceUri);
  const fallbackLang = lang === 'pt' ? 'pt-BR' : 'en-US';

  const speakNext = () => {
    if (sessionId !== activeSessionId) return;
    if (idx >= chunks.length) {
      options.onComplete?.();
      return;
    }

    const currentIdx = idx;
    const utterance = new SpeechSynthesisUtterance(chunks[currentIdx]);
    utterance.lang = preferred?.lang ?? fallbackLang;
    utterance.rate = rate;
    if (preferred) {
      utterance.voice = preferred;
    }

    options.onChunkStart?.(currentIdx);

    utterance.onend = () => {
      if (sessionId !== activeSessionId) return;
      idx = currentIdx + 1;
      speakNext();
    };

    utterance.onerror = (ev) => {
      // Canceled/interrupted errors occur normally on pause/stop/rate-change; never clobber UI state.
      if (sessionId !== activeSessionId) return;
      if (ev.error === 'canceled' || ev.error === 'interrupted') return;
      options.onError?.();
    };

    window.speechSynthesis.speak(utterance);
  };

  // Short micro-delay lets Chrome/Safari finish flushing cancel() cleanly before queuing the new utterance
  setTimeout(speakNext, 35);
  return sessionId;
}

export function pauseSpeech(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.pause();
}

export function resumeSpeech(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.resume();
}

export function stopSpeech(): void {
  cancelSpeechSession();
}
