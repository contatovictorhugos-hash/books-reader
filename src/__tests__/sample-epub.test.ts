import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { SAMPLE_CLASSICS, createSampleClassicEpub } from '@/lib/sample-epub';
import { hasZipMagicBytes } from '@/lib/security';

describe('sample-epub catalog', () => {
  it('exposes 4 distinct classic stories with complete metadata', () => {
    expect(SAMPLE_CLASSICS).toHaveLength(4);
    const ids = new Set(SAMPLE_CLASSICS.map((c) => c.id));
    const titles = new Set(SAMPLE_CLASSICS.map((c) => c.title));
    expect(ids.size).toBe(4);
    expect(titles.size).toBe(4);
    for (const c of SAMPLE_CLASSICS) {
      expect(c.author.length).toBeGreaterThan(2);
      expect(c.filename.endsWith('.epub')).toBe(true);
      expect(c.year).toBeGreaterThan(1800);
    }
  });

  it('generates valid EPUB 3 zip archives for every classic', async () => {
    for (const classic of SAMPLE_CLASSICS) {
      const file = await createSampleClassicEpub(classic.id);
      expect(file.type).toBe('application/epub+zip');
      expect(file.name).toBe(classic.filename);

      const bytes = new Uint8Array(await file.arrayBuffer());
      expect(hasZipMagicBytes(bytes)).toBe(true);

      const zip = await JSZip.loadAsync(bytes);
      expect(zip.file('mimetype')).not.toBeNull();
      expect(zip.file('META-INF/container.xml')).not.toBeNull();
      expect(zip.file('OEBPS/content.opf')).not.toBeNull();
      expect(zip.file('OEBPS/nav.xhtml')).not.toBeNull();
      expect(zip.file('OEBPS/ch1.xhtml')).not.toBeNull();
      expect(zip.file('OEBPS/ch3.xhtml')).not.toBeNull();

      const opf = await zip.file('OEBPS/content.opf')!.async('text');
      expect(opf).toContain(classic.title);
      expect(opf).toContain(classic.author);
    }
  });

  it('falls back to the first classic when given an unknown ID', async () => {
    const file = await createSampleClassicEpub('non-existent-id');
    expect(file.name).toBe(SAMPLE_CLASSICS[0].filename);
  });
});
