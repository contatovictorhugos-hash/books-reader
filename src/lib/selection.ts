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

  // Walk backward to sentence boundary
  let start = idx;
  while (start > 0 && idx - start < 140) {
    const ch = cleanBlock[start - 1];
    if ((ch === '.' || ch === '!' || ch === '?' || ch === '”' || ch === '"') && /\s/.test(cleanBlock[start] ?? '')) {
      break;
    }
    start--;
  }

  // Walk forward to sentence boundary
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
  // Ignore clicks on links or images
  const target = event.target as HTMLElement | null;
  if (target?.closest('a, img, svg, button')) return null;

  // 1. Check active text selection first (phrase or explicitly highlighted word)
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
    const rawText = selection.toString();
    const text = cleanTerm(rawText);
    if (text && text.length <= 160 && HAS_LETTER_RE.test(text)) {
      const range = selection.getRangeAt(0);
      if (container.contains(range.commonAncestorContainer)) {
        const rect = range.getBoundingClientRect();
        const block = getClosestBlock(range.startContainer, container);
        const contextSentence = extractSentenceAround(block?.textContent ?? text, text);
        return {
          text,
          isPhrase: /\s/.test(text),
          rect,
          contextSentence,
        };
      }
    }
    return null;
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

  // If clicking directly on whitespace next to a word, bail out gently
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

  // Trim leading/trailing punctuation/apostrophes
  while (start < end && /['’-]/.test(content[start])) start++;
  while (end > start && /['’-]/.test(content[end - 1])) end--;

  const word = content.slice(start, end).trim();
  if (!word || word.length > 48 || !HAS_LETTER_RE.test(word)) return null;

  const wordRange = document.createRange();
  wordRange.setStart(textNode, start);
  wordRange.setEnd(textNode, end);
  const rect = wordRange.getBoundingClientRect();

  // Only treat as hit if pointer is actually near the word bounding box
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

export function speakEnglish(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'en-US';
  utterance.rate = 0.94;

  const voices = window.speechSynthesis.getVoices();
  const preferred =
    voices.find((v) => v.lang === 'en-US' && /natural|samantha|google|aria|alex/i.test(v.name)) ??
    voices.find((v) => v.lang === 'en-US') ??
    voices.find((v) => v.lang.startsWith('en'));

  if (preferred) {
    utterance.voice = preferred;
  }

  window.speechSynthesis.speak(utterance);
}
