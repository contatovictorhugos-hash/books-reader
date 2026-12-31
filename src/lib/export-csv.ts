import {
  getEnglishDisplayTerm,
  getPortugueseDisplayTerm,
} from '@/lib/srs';
import type { BookRecord, ReadingStatus, VocabEntry } from '@/types/reader';

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * RFC-4180 CSV cell escaping with CSV Formula Injection neutralization.
 * Any cell beginning with =, +, -, @, \t, or \r (or leading whitespace before one)
 * is prefixed with a single quote so spreadsheet apps treat it as plain text.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = String(value);

  if (str.length > 0) {
    const trimmedLeading = str.replace(/^\s+/, '');
    if (FORMULA_PREFIX_RE.test(str) || FORMULA_PREFIX_RE.test(trimmedLeading)) {
      str = `'${str}`;
    }
  }

  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatGoodreadsDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}/${mm}/${dd}`;
}

export function mapStatusToGoodreadsShelf(status?: ReadingStatus): string {
  if (status === 'finished') return 'read';
  if (status === 'reading') return 'currently-reading';
  return 'to-read';
}

export function buildGoodreadsCsv(books: BookRecord[]): string {
  const header = [
    'Title',
    'Author',
    'ISBN',
    'My Rating',
    'Average Rating',
    'Publisher',
    'Number of Pages',
    'Date Read',
    'Date Added',
    'Exclusive Shelf',
    'My Review',
  ];

  const rows = books.map((book) => {
    const status: ReadingStatus =
      book.reading_status ??
      (book.overall_progress >= 0.98
        ? 'finished'
        : book.overall_progress > 0
        ? 'reading'
        : 'want_to_read');

    const myRating =
      typeof book.rating === 'number' && book.rating >= 1 && book.rating <= 5
        ? book.rating
        : 0;

    return [
      book.title,
      book.author,
      '',
      myRating,
      '',
      '',
      '',
      status === 'finished'
        ? formatGoodreadsDate(book.finished_at ?? book.last_read_at ?? book.updated_at)
        : '',
      formatGoodreadsDate(book.created_at),
      mapStatusToGoodreadsShelf(status),
      book.review ?? '',
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [header.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function buildAnkiVocabCsv(entries: VocabEntry[]): string {
  const header = [
    'English',
    'Portuguese',
    'Definition',
    'Phonetic',
    'Part of Speech',
    'Context Sentence',
    'Book',
    'Kind',
    'Direction',
    'Mastery',
  ];

  const rows = entries.map((entry) => {
    const english = getEnglishDisplayTerm(entry);
    const portuguese = getPortugueseDisplayTerm(entry);
    const kind =
      entry.entry_kind === 'phrase' || entry.is_phrase ? 'Phrase' : 'Word';
    const direction = entry.direction === 'pt-en' ? 'PT→EN' : 'EN→PT';

    return [
      english,
      portuguese,
      entry.definition_en ?? '',
      entry.phonetic ?? '',
      entry.part_of_speech ?? '',
      entry.context_sentence ?? '',
      entry.book_title ?? '',
      kind,
      direction,
      entry.mastery,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [header.map(escapeCsvCell).join(','), ...rows].join('\r\n');
}

export function downloadCsv(filename: string, csvContent: string): void {
  if (typeof window === 'undefined') return;
  const bom = '\uFEFF';
  const blob = new Blob([bom, csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
