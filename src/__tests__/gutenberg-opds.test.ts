import { describe, expect, it } from 'vitest';
import { parseGutenbergOpds } from '@/lib/gutenberg-opds';

const SAMPLE_OPDS = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <link rel="next" title="Next Page" href="/ebooks/search.opds/?start_index=26"/>
  <entry>
    <id>https://www.gutenberg.org/ebooks/55752.opds</id>
    <title>Dom Casmurro (Portuguese)</title>
    <content type="text">Machado de Assis</content>
  </entry>
  <entry>
    <id>https://www.gutenberg.org/ebooks/84.opds</id>
    <title>Frankenstein; or, The modern Prometheus</title>
    <content type="text">Mary Wollstonecraft Shelley &amp; Co.</content>
  </entry>
  <entry>
    <id>https://www.gutenberg.org/ebooks/84.opds</id>
    <title>Duplicate Entry</title>
    <content type="text">Ignored</content>
  </entry>
</feed>`;

describe('gutenberg-opds parser', () => {
  it('parses IDs, cleans language suffixes, decodes entities, deduplicates, and detects next page', () => {
    const parsed = parseGutenbergOpds(SAMPLE_OPDS, 'en');
    expect(parsed.hasNext).toBe(true);
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]).toEqual({
      id: 55752,
      title: 'Dom Casmurro',
      author: 'Machado de Assis',
      language: 'pt',
      downloadCount: 0,
      subjects: [],
    });
    expect(parsed.items[1]).toEqual({
      id: 84,
      title: 'Frankenstein; or, The modern Prometheus',
      author: 'Mary Wollstonecraft Shelley & Co.',
      language: 'en',
      downloadCount: 0,
      subjects: [],
    });
  });

  it('handles empty feeds cleanly', () => {
    const parsed = parseGutenbergOpds('<feed></feed>', 'en');
    expect(parsed.hasNext).toBe(false);
    expect(parsed.items).toEqual([]);
  });

  it('decodes numeric and hex XML entities, skips malformed entries, and handles missing author', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
    <feed>
      <link rel='next' href='/next'/>
      <entry>
        <id>https://www.gutenberg.org/ebooks/not-a-number.opds</id>
        <title>Invalid ID Book</title>
      </entry>
      <entry>
        <id>https://www.gutenberg.org/ebooks/42.opds</id>
        <title>Mem&#243;rias &#x2014; Edi&#231;&#227;o Especial (English)</title>
      </entry>
    </feed>`;
    const parsed = parseGutenbergOpds(xml, 'pt');
    expect(parsed.hasNext).toBe(true);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]).toEqual({
      id: 42,
      title: 'Memórias — Edição Especial',
      author: 'Unknown Author',
      language: 'en',
      downloadCount: 0,
      subjects: [],
    });
  });

  it('caps parsed entries at 25 items per page', () => {
    const entries = Array.from({ length: 35 }, (_, i) => `
      <entry>
        <id>https://www.gutenberg.org/ebooks/${i + 1}.opds</id>
        <title>Book ${i + 1}</title>
        <content>Author ${i + 1}</content>
      </entry>
    `).join('');
    const parsed = parseGutenbergOpds(`<feed>${entries}</feed>`, 'en');
    expect(parsed.items).toHaveLength(25);
  });
});
