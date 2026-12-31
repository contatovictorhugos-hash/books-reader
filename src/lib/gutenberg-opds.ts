import type { BookLanguage } from '@/types/reader';

export interface CatalogBookItem {
  id: number;
  title: string;
  author: string;
  language: BookLanguage;
  downloadCount: number;
  subjects: string[];
}

export interface ParsedOpdsFeed {
  items: CatalogBookItem[];
  hasNext: boolean;
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTagText(xml: string, tagName: string): string {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)</${tagName}>`, 'i');
  const match = re.exec(xml);
  if (!match?.[1]) return '';
  return decodeXmlEntities(match[1].replace(/<[^>]+>/g, ''));
}

function cleanGutenbergTitle(raw: string): string {
  return raw
    .replace(/\s*\((Portuguese|English|French|Spanish|German)\)\s*$/i, '')
    .trim()
    .slice(0, 180);
}

/**
 * Parse Project Gutenberg's official Atom/OPDS search feed safely using bounded regex extraction
 * (no external XML parser dependencies, zero XXE risk).
 */
export function parseGutenbergOpds(xml: string, fallbackLang: BookLanguage): ParsedOpdsFeed {
  const items: CatalogBookItem[] = [];
  const seenIds = new Set<number>();

  const hasNext = /<link\b[^>]*\brel=["']next["'][^>]*>/i.test(xml);

  const entryRe = /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi;
  let match: RegExpExecArray | null;
  while ((match = entryRe.exec(xml)) !== null) {
    const block = match[1];
    const idRaw = extractTagText(block, 'id');
    const idMatch = /\/ebooks\/(\d+)(?:\.opds)?\b/i.exec(idRaw);
    const id = idMatch ? Number.parseInt(idMatch[1], 10) : NaN;
    if (!Number.isInteger(id) || id < 1 || seenIds.has(id)) continue;

    const rawTitle = extractTagText(block, 'title');
    const title = cleanGutenbergTitle(rawTitle);
    if (!title) continue;

    const rawAuthor = extractTagText(block, 'content');
    const author = rawAuthor ? rawAuthor.slice(0, 120) : 'Unknown Author';

    const langFromTitle: BookLanguage = /\(Portuguese\)\s*$/i.test(rawTitle)
      ? 'pt'
      : /\(English\)\s*$/i.test(rawTitle)
      ? 'en'
      : fallbackLang;

    seenIds.add(id);
    items.push({
      id,
      title,
      author,
      language: langFromTitle,
      downloadCount: 0,
      subjects: [],
    });

    if (items.length >= 25) break;
  }

  return { items, hasNext };
}
