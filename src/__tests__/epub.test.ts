import { describe, expect, it } from 'vitest';
import { detectBookLanguage, resolvePath } from '@/lib/epub';

describe('epub helpers', () => {
  it('respects explicit OPF language metadata', () => {
    expect(detectBookLanguage('pt-BR', 'the and with you')).toBe('pt');
    expect(detectBookLanguage('en-GB', 'uma casa com pão e coração')).toBe('en');
  });

  it('falls back to stopword and diacritic heuristic when OPF language is missing', () => {
    expect(
      detectBookLanguage(
        '',
        'Não era uma questão de coração, mas de razão para ficar com você na cidade.'
      )
    ).toBe('pt');
    expect(
      detectBookLanguage(
        null,
        'The wind moved through the quiet valley when they returned from the old house.'
      )
    ).toBe('en');
  });

  it('resolves relative and parent EPUB zip paths safely', () => {
    expect(resolvePath('OEBPS/text/', '../images/cover.jpg')).toBe('OEBPS/images/cover.jpg');
    expect(resolvePath('OEBPS/', './ch1.xhtml#section-2')).toBe('OEBPS/ch1.xhtml');
    expect(resolvePath('OEBPS/', '../../etc/passwd')).toBe('etc/passwd');
    expect(resolvePath('OEBPS/', 'My%20Chapter%201.xhtml?foo=bar')).toBe('OEBPS/My Chapter 1.xhtml');
    expect(resolvePath('OEBPS/', '/root/ch2.xhtml')).toBe('root/ch2.xhtml');
  });
});
