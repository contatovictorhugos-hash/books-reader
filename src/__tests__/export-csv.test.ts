import { describe, expect, it } from 'vitest';
import {
  buildAnkiVocabCsv,
  buildGoodreadsCsv,
  escapeCsvCell,
  mapStatusToGoodreadsShelf,
} from '@/lib/export-csv';
import type { BookRecord, VocabEntry } from '@/types/reader';

describe('export-csv', () => {
  it('neutralizes formula injection payloads', () => {
    const payloads = [
      '=cmd|" /C calc"!A0',
      '+2+3',
      '-2+3',
      '@SUM(1+1)',
      '\t=1+1',
      '\r=1+1',
      '   =1+1',
      '\n=1+1',
    ];
    for (const p of payloads) {
      const escaped = escapeCsvCell(p);
      const unwrapped = escaped.startsWith('"')
        ? escaped.slice(1, -1).replace(/""/g, '"')
        : escaped;
      expect(unwrapped.startsWith("'"), `Expected leading quote for ${p}`).toBe(true);
    }
  });

  it('quotes RFC-4180 cells with commas, quotes, and newlines', () => {
    expect(escapeCsvCell('Normal, "quoted"\ntext')).toBe('"Normal, ""quoted""\ntext"');
    expect(escapeCsvCell('Simple')).toBe('Simple');
    expect(escapeCsvCell(null)).toBe('');
  });

  it('maps reading statuses to official Goodreads shelves', () => {
    expect(mapStatusToGoodreadsShelf('finished')).toBe('read');
    expect(mapStatusToGoodreadsShelf('reading')).toBe('currently-reading');
    expect(mapStatusToGoodreadsShelf('want_to_read')).toBe('to-read');
  });

  it('builds valid Goodreads CSV with official columns', () => {
    const books: BookRecord[] = [
      {
        id: '1',
        user_id: 'u1',
        title: '=Malicious Title',
        author: 'Jane Austen',
        language: 'en',
        description: null,
        cover_path: null,
        cover_url: null,
        epub_path: 'u1/1.epub',
        file_size_bytes: 1000,
        toc: [],
        chapter_count: 10,
        current_chapter_index: 9,
        scroll_progress: 1,
        overall_progress: 1,
        reading_status: 'finished',
        rating: 5,
        review: 'Sharp, funny prose.',
        finished_at: '2026-12-30T12:00:00Z',
        last_read_at: '2026-12-30T12:00:00Z',
        created_at: '2026-12-01T12:00:00Z',
        updated_at: '2026-12-30T12:00:00Z',
      },
    ];
    const csv = buildGoodreadsCsv(books);
    const [header, row] = csv.split('\r\n');
    expect(header).toBe(
      'Title,Author,ISBN,My Rating,Average Rating,Publisher,Number of Pages,Date Read,Date Added,Exclusive Shelf,My Review'
    );
    expect(row).toContain("'=Malicious Title");
    expect(row).toContain('2026/12/30');
    expect(row).toContain('read');
    expect(row).toContain('"Sharp, funny prose."');
  });

  it('keeps English first in Anki CSV even for PT->EN entries', () => {
    const entries: VocabEntry[] = [
      {
        id: 'v1',
        user_id: 'u1',
        book_id: '1',
        book_title: 'Dom Casmurro',
        chapter_title: 'Cap. 1',
        chapter_index: 0,
        term: 'saudade',
        normalized_term: 'saudade',
        is_phrase: false,
        entry_kind: 'word',
        direction: 'pt-en',
        translation_pt: 'longing',
        definition_en: 'A feeling of wistful longing.',
        phonetic: '/ˈlɔŋɪŋ/',
        part_of_speech: 'noun',
        context_sentence: 'Sentia uma grande saudade.',
        notes: '',
        mastery: 'reviewing',
        interval_days: 3,
        next_review_at: '2026-12-31T00:00:00Z',
        created_at: '2026-12-20T00:00:00Z',
      },
    ];
    const csv = buildAnkiVocabCsv(entries);
    const [, row] = csv.split('\r\n');
    expect(row.startsWith('longing,saudade,')).toBe(true);
  });

  it('returns header-only CSV for empty inputs and handles missing dates/ratings', () => {
    expect(buildGoodreadsCsv([])).toBe(
      'Title,Author,ISBN,My Rating,Average Rating,Publisher,Number of Pages,Date Read,Date Added,Exclusive Shelf,My Review'
    );
    expect(buildAnkiVocabCsv([])).toBe(
      'English,Portuguese,Definition,Phonetic,Part of Speech,Context Sentence,Book,Kind,Direction,Mastery'
    );
    const book: BookRecord = {
      id: '2',
      user_id: 'u1',
      title: 'Unrated Book',
      author: 'Author',
      language: 'en',
      description: null,
      cover_path: null,
      cover_url: null,
      epub_path: 'u1/2.epub',
      file_size_bytes: 500,
      toc: [],
      chapter_count: 1,
      current_chapter_index: 0,
      scroll_progress: 0,
      overall_progress: 0,
      rating: null,
      last_read_at: null,
      created_at: 'invalid-date',
      updated_at: 'invalid-date',
    };
    const [, row] = buildGoodreadsCsv([book]).split('\r\n');
    expect(row).toBe('Unrated Book,Author,,0,,,,,,to-read,');
  });
});
