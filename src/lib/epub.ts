import JSZip from 'jszip';
import DOMPurify from 'dompurify';
import type {
  BookLanguage,
  BookSearchResult,
  LoadedChapter,
  ParsedEpub,
  TocItem,
} from '@/types/reader';

const PT_STOPWORDS = new Set([
  'de', 'que', 'nao', 'não', 'para', 'com', 'uma', 'por', 'mais', 'como',
  'mas', 'foi', 'sao', 'são', 'das', 'dos', 'pelo', 'pela', 'tambem', 'também',
  'sobre', 'entre', 'muito', 'sem', 'quando', 'isso', 'esta', 'está', 'voce',
  'você', 'entao', 'então', 'porque', 'ainda', 'depois', 'fazer', 'seu', 'sua',
]);

const EN_STOPWORDS = new Set([
  'the', 'and', 'that', 'have', 'for', 'not', 'with', 'you', 'this', 'but',
  'his', 'from', 'they', 'say', 'her', 'she', 'will', 'one', 'all', 'would',
  'there', 'their', 'what', 'out', 'about', 'who', 'get', 'which', 'when', 'into',
]);

export function detectBookLanguage(
  opfLanguage: string | null | undefined,
  sampleText: string
): BookLanguage {
  const normalized = (opfLanguage ?? '').trim().toLowerCase();
  if (normalized.startsWith('pt')) return 'pt';
  if (normalized.startsWith('en')) return 'en';

  // Heuristic over the first ~500 words (stopwords + PT diacritics)
  const words = sampleText
    .toLowerCase()
    .replace(/[^a-zà-öø-ÿ\s]/gi, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 500);

  let ptScore = 0;
  let enScore = 0;
  for (const word of words) {
    if (PT_STOPWORDS.has(word)) ptScore += 2;
    if (EN_STOPWORDS.has(word)) enScore += 2;
    if (/[ãõç]/.test(word)) ptScore += 3;
    else if (/[áéíóúâêôà]/.test(word)) ptScore += 1;
  }

  return ptScore > enScore ? 'pt' : 'en';
}

interface ManifestItem {
  id: string;
  href: string; // resolved zip path
  rawHref: string;
  mediaType: string;
  properties: string;
}

function getDirectory(path: string): string {
  const idx = path.lastIndexOf('/');
  return idx === -1 ? '' : path.slice(0, idx + 1);
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function resolvePath(baseDir: string, relativeHref: string): string {
  const cleanHref = relativeHref.split('#')[0].split('?')[0].trim();
  const decodedHref = safeDecode(cleanHref);
  if (!decodedHref) return baseDir.replace(/\/+$/, '');

  const combined = decodedHref.startsWith('/')
    ? decodedHref.slice(1)
    : `${baseDir}${decodedHref}`;

  const parts = combined.split('/');
  const resolved: string[] = [];

  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }

  return resolved.join('/');
}

function getZipFile(zip: JSZip, path: string): JSZip.JSZipObject | null {
  const direct = zip.file(path);
  if (direct) return direct;

  const decoded = safeDecode(path);
  const byDecoded = zip.file(decoded);
  if (byDecoded) return byDecoded;

  // Case-insensitive fallback for EPUBs with inconsistent casing
  const lower = decoded.toLowerCase();
  const matchKey = Object.keys(zip.files).find(
    (k) => !zip.files[k].dir && safeDecode(k).toLowerCase() === lower
  );
  return matchKey ? zip.file(matchKey) : null;
}

function firstTextByLocalName(root: ParentNode, localName: string): string | null {
  const all = root.querySelectorAll('*');
  for (const el of Array.from(all)) {
    if (el.localName.toLowerCase() === localName.toLowerCase()) {
      const txt = el.textContent?.trim();
      if (txt) return txt;
    }
  }
  return null;
}

function elementsByLocalName(root: ParentNode, localName: string): Element[] {
  const target = localName.toLowerCase();
  return Array.from(root.querySelectorAll('*')).filter(
    (el) => el.localName.toLowerCase() === target
  );
}

function parseXml(xmlText: string): Document {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) {
    return parser.parseFromString(xmlText, 'text/html');
  }
  return doc;
}

function guessMimeType(path: string, fallback = 'application/octet-stream'): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'svg':
      return 'image/svg+xml';
    default:
      return fallback;
  }
}

interface ParsedPackage {
  zip: JSZip;
  opfDir: string;
  title: string;
  author: string;
  language: BookLanguage;
  description: string | null;
  manifest: Map<string, ManifestItem>;
  spine: ManifestItem[];
  coverItem: ManifestItem | null;
  toc: TocItem[];
}

const MAX_EPUB_UNCOMPRESSED_BYTES = 120 * 1024 * 1024;
const MAX_EPUB_ENTRY_COUNT = 5000;

async function parseEpubPackage(input: File | ArrayBuffer): Promise<ParsedPackage> {
  const buffer = input instanceof ArrayBuffer ? input : await input.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  // Basic zip-bomb guard using ZIP central directory metadata
  const entryKeys = Object.keys(zip.files);
  if (entryKeys.length > MAX_EPUB_ENTRY_COUNT) {
    throw new Error('Invalid EPUB: archive contains too many entries.');
  }
  let declaredBytes = 0;
  for (const key of entryKeys) {
    const entry = zip.files[key] as JSZip.JSZipObject & {
      _data?: { uncompressedSize?: number };
    };
    const sz = entry?._data?.uncompressedSize;
    if (typeof sz === 'number' && sz > 0) {
      declaredBytes += sz;
      if (declaredBytes > MAX_EPUB_UNCOMPRESSED_BYTES) {
        throw new Error('Invalid EPUB: uncompressed archive exceeds safety limit.');
      }
    }
  }

  // 1. Locate OPF package via META-INF/container.xml
  const containerFile = getZipFile(zip, 'META-INF/container.xml');
  if (!containerFile) {
    throw new Error('Invalid EPUB: META-INF/container.xml not found.');
  }

  const containerXml = await containerFile.async('text');
  const containerDoc = parseXml(containerXml);
  const rootfile = elementsByLocalName(containerDoc, 'rootfile')[0];
  const opfPath = rootfile?.getAttribute('full-path');
  if (!opfPath) {
    throw new Error('Invalid EPUB: OPF rootfile path missing.');
  }

  const normalizedOpfPath = resolvePath('', opfPath);
  const opfDir = getDirectory(normalizedOpfPath);
  const opfFile = getZipFile(zip, normalizedOpfPath);
  if (!opfFile) {
    throw new Error(`Invalid EPUB: package file "${opfPath}" not found.`);
  }

  const opfXml = await opfFile.async('text');
  const opfDoc = parseXml(opfXml);

  // 2. Metadata
  const metadataEl = elementsByLocalName(opfDoc, 'metadata')[0] ?? opfDoc;
  const title = firstTextByLocalName(metadataEl, 'title') ?? 'Untitled Book';
  const author = firstTextByLocalName(metadataEl, 'creator') ?? 'Unknown Author';
  const rawLanguage = firstTextByLocalName(metadataEl, 'language');
  const rawDescription = firstTextByLocalName(metadataEl, 'description');
  const description = rawDescription
    ? rawDescription.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600)
    : null;

  // 3. Manifest
  const manifest = new Map<string, ManifestItem>();
  const manifestItems = elementsByLocalName(opfDoc, 'item');
  for (const item of manifestItems) {
    const id = item.getAttribute('id');
    const rawHref = item.getAttribute('href');
    if (!id || !rawHref) continue;

    manifest.set(id, {
      id,
      rawHref,
      href: resolvePath(opfDir, rawHref),
      mediaType: item.getAttribute('media-type') ?? '',
      properties: item.getAttribute('properties') ?? '',
    });
  }

  // 4. Spine
  const spineEl = elementsByLocalName(opfDoc, 'spine')[0];
  const spineRefs = spineEl ? elementsByLocalName(spineEl, 'itemref') : [];
  const spine: ManifestItem[] = [];
  for (const ref of spineRefs) {
    const idref = ref.getAttribute('idref');
    if (!idref) continue;
    const item = manifest.get(idref);
    if (item && (item.mediaType.includes('html') || item.mediaType.includes('xml') || /\.(x?html?|xml)$/i.test(item.href))) {
      spine.push(item);
    }
  }

  if (spine.length === 0) {
    // Fallback: include HTML/XHTML manifest items
    for (const item of manifest.values()) {
      if (item.mediaType.includes('html') || /\.(x?html?)$/i.test(item.href)) {
        spine.push(item);
      }
    }
  }

  if (spine.length === 0) {
    throw new Error('Invalid EPUB: no readable chapters found in spine.');
  }

  // Map normalized href -> spine index
  const hrefToIndex = new Map<string, number>();
  spine.forEach((item, index) => {
    hrefToIndex.set(item.href.toLowerCase(), index);
  });

  // 5. Cover extraction (EPUB 3 -> EPUB 2 -> manifest heuristic)
  let coverItem: ManifestItem | null = null;
  for (const item of manifest.values()) {
    if (item.properties.split(/\s+/).includes('cover-image') && item.mediaType.startsWith('image/')) {
      coverItem = item;
      break;
    }
  }

  if (!coverItem) {
    const coverMeta = elementsByLocalName(metadataEl, 'meta').find(
      (el) => el.getAttribute('name')?.toLowerCase() === 'cover'
    );
    const coverId = coverMeta?.getAttribute('content');
    if (coverId && manifest.has(coverId)) {
      const candidate = manifest.get(coverId)!;
      if (candidate.mediaType.startsWith('image/') || /\.(jpe?g|png|webp|gif|svg)$/i.test(candidate.href)) {
        coverItem = candidate;
      }
    }
  }

  if (!coverItem) {
    for (const item of manifest.values()) {
      if (
        (item.mediaType.startsWith('image/') || /\.(jpe?g|png|webp|gif)$/i.test(item.href)) &&
        /cover/i.test(`${item.id} ${item.href}`)
      ) {
        coverItem = item;
        break;
      }
    }
  }

  // 6. TOC parsing (EPUB 3 nav -> EPUB 2 ncx -> spine fallback)
  let toc: TocItem[] = [];

  // EPUB 3 nav document
  const navItem = Array.from(manifest.values()).find((item) =>
    item.properties.split(/\s+/).includes('nav')
  );
  if (navItem) {
    const navFile = getZipFile(zip, navItem.href);
    if (navFile) {
      const navText = await navFile.async('text');
      const navDoc = new DOMParser().parseFromString(navText, 'text/html');
      const navDir = getDirectory(navItem.href);

      const navEls = Array.from(navDoc.querySelectorAll('nav'));
      const tocNav =
        navEls.find((n) => {
          const epubType = n.getAttribute('epub:type') ?? n.getAttribute('role') ?? '';
          return epubType.toLowerCase().includes('toc') || epubType.toLowerCase().includes('doc-toc');
        }) ?? navEls[0];

      if (tocNav) {
        const parseList = (listEl: Element, level: number, acc: TocItem[]) => {
          for (const child of Array.from(listEl.children)) {
            if (child.tagName.toLowerCase() !== 'li') continue;
            const link = child.querySelector(':scope > a, :scope > span > a');
            const label = (link?.textContent ?? child.querySelector(':scope > span')?.textContent ?? '')
              .replace(/\s+/g, ' ')
              .trim();
            const rawHref = link?.getAttribute('href') ?? '';

            if (label && rawHref) {
              const targetPath = resolvePath(navDir, rawHref);
              const chapterIndex = hrefToIndex.get(targetPath.toLowerCase());
              if (chapterIndex !== undefined) {
                acc.push({
                  id: `toc-${acc.length}`,
                  label,
                  href: rawHref.includes('#') ? `${targetPath}#${rawHref.split('#')[1]}` : targetPath,
                  chapterIndex,
                  level,
                });
              }
            }

            const nested = child.querySelector(':scope > ol, :scope > ul');
            if (nested && level < 3) {
              parseList(nested, level + 1, acc);
            }
          }
        };

        const rootList = tocNav.querySelector('ol, ul');
        if (rootList) {
          parseList(rootList, 0, toc);
        }
      }
    }
  }

  // EPUB 2 toc.ncx fallback
  if (toc.length === 0) {
    const ncxId = spineEl?.getAttribute('toc');
    const ncxItem =
      (ncxId ? manifest.get(ncxId) : null) ??
      Array.from(manifest.values()).find(
        (item) =>
          item.mediaType === 'application/x-dtbncx+xml' || /\.ncx$/i.test(item.href)
      );

    if (ncxItem) {
      const ncxFile = getZipFile(zip, ncxItem.href);
      if (ncxFile) {
        const ncxText = await ncxFile.async('text');
        const ncxDoc = parseXml(ncxText);
        const ncxDir = getDirectory(ncxItem.href);
        const navMap = elementsByLocalName(ncxDoc, 'navMap')[0];

        if (navMap) {
          const walkNavPoints = (parent: Element, level: number, acc: TocItem[]) => {
            const directPoints = Array.from(parent.children).filter(
              (el) => el.localName.toLowerCase() === 'navpoint'
            );
            for (const np of directPoints) {
              const navLabel = Array.from(np.children).find(
                (el) => el.localName.toLowerCase() === 'navlabel'
              );
              const labelText = navLabel ? firstTextByLocalName(navLabel, 'text') : null;
              const contentEl = Array.from(np.children).find(
                (el) => el.localName.toLowerCase() === 'content'
              );
              const src = contentEl?.getAttribute('src') ?? '';

              if (labelText && src) {
                const targetPath = resolvePath(ncxDir, src);
                const chapterIndex = hrefToIndex.get(targetPath.toLowerCase());
                if (chapterIndex !== undefined) {
                  acc.push({
                    id: np.getAttribute('id') ?? `toc-${acc.length}`,
                    label: labelText.replace(/\s+/g, ' ').trim(),
                    href: src.includes('#') ? `${targetPath}#${src.split('#')[1]}` : targetPath,
                    chapterIndex,
                    level,
                  });
                }
              }

              if (level < 3) {
                walkNavPoints(np, level + 1, acc);
              }
            }
          };

          walkNavPoints(navMap, 0, toc);
        }
      }
    }
  }

  // Spine fallback if TOC is still empty
  if (toc.length === 0) {
    toc = spine.map((item, index) => ({
      id: `spine-${index}`,
      label: `Section ${index + 1}`,
      href: item.href,
      chapterIndex: index,
      level: 0,
    }));
  }

  // Detect book language from <dc:language> with ~500-word content heuristic fallback
  let sampleText = '';
  const langLower = (rawLanguage ?? '').trim().toLowerCase();
  if (!langLower.startsWith('pt') && !langLower.startsWith('en')) {
    for (const item of spine.slice(0, 3)) {
      const f = getZipFile(zip, item.href);
      if (!f) continue;
      const html = await f.async('text');
      const stripped = html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      sampleText += ` ${stripped}`;
      if (sampleText.split(/\s+/).length >= 500) break;
    }
  }
  const language = detectBookLanguage(rawLanguage, sampleText);

  return {
    zip,
    opfDir,
    title,
    author,
    language,
    description,
    manifest,
    spine,
    coverItem,
    toc,
  };
}

export async function parseEpubMetadata(input: File | ArrayBuffer): Promise<ParsedEpub> {
  const pkg = await parseEpubPackage(input);

  let coverBlob: Blob | null = null;
  let coverMimeType: string | null = null;

  if (pkg.coverItem) {
    const file = getZipFile(pkg.zip, pkg.coverItem.href);
    if (file) {
      const mime = pkg.coverItem.mediaType.startsWith('image/')
        ? pkg.coverItem.mediaType
        : guessMimeType(pkg.coverItem.href, 'image/jpeg');
      const data = await file.async('arraybuffer');
      coverBlob = new Blob([data], { type: mime });
      coverMimeType = mime;
    }
  }

  return {
    title: pkg.title,
    author: pkg.author,
    language: pkg.language,
    description: pkg.description,
    coverBlob,
    coverMimeType,
    toc: pkg.toc,
    chapterCount: pkg.spine.length,
  };
}

export class EpubReaderEngine {
  private zip: JSZip;
  private spine: ManifestItem[];
  public toc: TocItem[];
  public title: string;
  public author: string;
  private hrefToIndex: Map<string, number>;
  private objectUrls: string[] = [];
  private plainTextCache: Map<number, string> = new Map();

  private constructor(pkg: ParsedPackage) {
    this.zip = pkg.zip;
    this.spine = pkg.spine;
    this.toc = pkg.toc;
    this.title = pkg.title;
    this.author = pkg.author;
    this.hrefToIndex = new Map<string, number>();
    pkg.spine.forEach((item, index) => {
      this.hrefToIndex.set(item.href.toLowerCase(), index);
    });
  }

  static async fromArrayBuffer(buffer: ArrayBuffer): Promise<EpubReaderEngine> {
    const pkg = await parseEpubPackage(buffer);
    return new EpubReaderEngine(pkg);
  }

  get chapterCount(): number {
    return this.spine.length;
  }

  getChapterTitle(index: number): string {
    const match = this.toc.find((t) => t.chapterIndex === index);
    return match?.label ?? `Chapter ${index + 1}`;
  }

  private async getChapterPlainText(index: number): Promise<string> {
    const cached = this.plainTextCache.get(index);
    if (cached !== undefined) return cached;

    const item = this.spine[index];
    if (!item) return '';
    const file = getZipFile(this.zip, item.href);
    if (!file) return '';

    const rawHtml = await file.async('text');
    const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
    // Remove script/style noise
    doc.querySelectorAll('script, style').forEach((el) => el.remove());
    const text = (doc.body?.textContent ?? '').replace(/\s+/g, ' ').trim();
    this.plainTextCache.set(index, text);
    return text;
  }

  async searchBook(query: string, maxResults = 60): Promise<BookSearchResult[]> {
    const cleaned = query.replace(/\s+/g, ' ').trim();
    if (cleaned.length < 2) return [];

    const needle = cleaned.toLowerCase();
    const results: BookSearchResult[] = [];

    for (let i = 0; i < this.spine.length; i++) {
      const text = await this.getChapterPlainText(i);
      if (!text) continue;
      const lower = text.toLowerCase();
      const chapterTitle = this.getChapterTitle(i);

      let fromIdx = 0;
      while (results.length < maxResults) {
        const hitIdx = lower.indexOf(needle, fromIdx);
        if (hitIdx === -1) break;

        const start = Math.max(0, hitIdx - 48);
        const end = Math.min(text.length, hitIdx + cleaned.length + 72);
        const prefix = start > 0 ? '…' : '';
        const suffix = end < text.length ? '…' : '';
        const snippet = `${prefix}${text.slice(start, end).trim()}${suffix}`;

        results.push({
          chapterIndex: i,
          chapterTitle,
          snippet,
          matchText: text.slice(hitIdx, hitIdx + cleaned.length),
          charRatio: hitIdx / Math.max(1, text.length),
        });

        fromIdx = hitIdx + Math.max(1, cleaned.length);
      }

      if (results.length >= maxResults) break;
    }

    return results;
  }

  resolveHrefToChapterIndex(currentHref: string, targetHref: string): number | null {
    const cleanTarget = targetHref.trim();
    if (!cleanTarget || /^https?:|^mailto:|^tel:/i.test(cleanTarget)) {
      return null;
    }
    if (cleanTarget.startsWith('#')) {
      return this.hrefToIndex.get(currentHref.split('#')[0].toLowerCase()) ?? null;
    }
    const baseDir = getDirectory(currentHref);
    const resolved = resolvePath(baseDir, cleanTarget);
    const idx = this.hrefToIndex.get(resolved.toLowerCase());
    return idx ?? null;
  }

  revokeAssetUrls(): void {
    for (const url of this.objectUrls) {
      URL.revokeObjectURL(url);
    }
    this.objectUrls = [];
  }

  async loadChapter(index: number): Promise<LoadedChapter> {
    const safeIndex = Math.max(0, Math.min(index, this.spine.length - 1));
    const item = this.spine[safeIndex];
    const file = getZipFile(this.zip, item.href);

    if (!file) {
      return {
        index: safeIndex,
        title: this.getChapterTitle(safeIndex),
        html: '<p>This section could not be loaded from the EPUB file.</p>',
        href: item.href,
      };
    }

    // Revoke previous chapter's blob URLs to prevent memory leaks
    this.revokeAssetUrls();

    const rawHtml = await file.async('text');
    const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
    const chapterDir = getDirectory(item.href);

    // Resolve relative <img> sources into blob URLs
    const imgs = Array.from(doc.querySelectorAll('img'));
    for (const img of imgs) {
      const src = img.getAttribute('src');
      if (!src || src.startsWith('data:') || /^https?:/i.test(src)) continue;
      const assetPath = resolvePath(chapterDir, src);
      const assetFile = getZipFile(this.zip, assetPath);
      if (assetFile) {
        const buf = await assetFile.async('arraybuffer');
        const blobUrl = URL.createObjectURL(
          new Blob([buf], { type: guessMimeType(assetPath, 'image/jpeg') })
        );
        this.objectUrls.push(blobUrl);
        img.setAttribute('src', blobUrl);
        img.setAttribute('loading', 'lazy');
      } else {
        img.remove();
      }
    }

    // Resolve SVG <image href/xlink:href> into blob URLs
    const svgImages = Array.from(doc.querySelectorAll('image'));
    for (const svgImg of svgImages) {
      const href = svgImg.getAttribute('href') ?? svgImg.getAttribute('xlink:href');
      if (!href || href.startsWith('data:') || /^https?:/i.test(href)) continue;
      const assetPath = resolvePath(chapterDir, href);
      const assetFile = getZipFile(this.zip, assetPath);
      if (assetFile) {
        const buf = await assetFile.async('arraybuffer');
        const blobUrl = URL.createObjectURL(
          new Blob([buf], { type: guessMimeType(assetPath, 'image/jpeg') })
        );
        this.objectUrls.push(blobUrl);
        svgImg.setAttribute('href', blobUrl);
        svgImg.removeAttribute('xlink:href');
      }
    }

    // Rewrite links: internal -> data-epub-href, external -> safe target
    const links = Array.from(doc.querySelectorAll('a'));
    for (const a of links) {
      const href = a.getAttribute('href');
      if (!href) continue;
      if (/^https?:|^mailto:/i.test(href)) {
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener noreferrer');
      } else {
        a.setAttribute('data-epub-href', href);
        a.removeAttribute('href');
      }
    }

    // Extract clean body innerHTML
    const bodyHtml = doc.body?.innerHTML ?? rawHtml;

    // Sanitize strictly with DOMPurify
    const sanitized = DOMPurify.sanitize(bodyHtml, {
      FORBID_TAGS: [
        'script',
        'style',
        'iframe',
        'object',
        'embed',
        'form',
        'input',
        'link',
        'meta',
        'button',
        'textarea',
        'select',
        'foreignObject',
        'animate',
        'animateTransform',
        'set',
      ],
      FORBID_ATTR: [
        'style',
        'onerror',
        'onload',
        'onclick',
        'onmouseover',
        'onmouseout',
        'onfocus',
        'onblur',
        'onchange',
        'onsubmit',
      ],
      ADD_ATTR: ['data-epub-href', 'target', 'rel', 'loading'],
      ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|blob|data):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i,
    });

    // Try to derive a nicer heading title when TOC label is generic
    const firstHeading = doc.body?.querySelector('h1, h2, h3')?.textContent?.replace(/\s+/g, ' ').trim();
    const tocLabel = this.toc.find((t) => t.chapterIndex === safeIndex)?.label;
    const title = tocLabel || firstHeading || `Section ${safeIndex + 1}`;

    return {
      index: safeIndex,
      title: title.slice(0, 120),
      html: sanitized,
      href: item.href,
    };
  }
}
