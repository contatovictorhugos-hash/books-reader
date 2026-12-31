export type BookLanguage = 'en' | 'pt';
export type VocabDirection = 'en-pt' | 'pt-en';
export type ReadingStatus = 'want_to_read' | 'reading' | 'finished';
export type VocabKind = 'word' | 'phrase';

export interface ReaderUser {
  id: string;
  email: string;
  name: string;
  avatar_color: string;
  created_at: string;
  updated_at?: string;
}

export interface TocItem {
  id: string;
  label: string;
  href: string;
  chapterIndex: number;
  level: number;
}

export interface BookRecord {
  id: string;
  user_id: string | null;
  title: string;
  author: string;
  language: BookLanguage | string;
  description: string | null;
  cover_path: string | null;
  cover_url: string | null;
  epub_path: string;
  file_size_bytes: number;
  toc: TocItem[];
  chapter_count: number;
  current_chapter_index: number;
  scroll_progress: number;
  overall_progress: number;
  reading_status?: ReadingStatus;
  rating?: number | null;
  review?: string;
  finished_at?: string | null;
  last_read_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReadingSessionRecord {
  id: string;
  user_id: string;
  book_id: string;
  activity_date: string;
  pages_read: number;
  chapters_read: number;
  minutes_spent: number;
  updated_at: string;
}

export type MasteryStatus = 'learning' | 'reviewing' | 'mastered';

export interface VocabEntry {
  id: string;
  user_id: string | null;
  book_id: string | null;
  book_title: string;
  chapter_title: string;
  chapter_index: number;
  term: string;
  normalized_term: string;
  is_phrase: boolean;
  entry_kind?: VocabKind;
  direction: VocabDirection;
  translation_pt: string;
  definition_en: string | null;
  phonetic: string | null;
  part_of_speech: string | null;
  context_sentence: string;
  notes: string;
  mastery: MasteryStatus;
  interval_days: number;
  next_review_at: string;
  created_at: string;
}

export interface TranslationResult {
  term: string;
  normalizedTerm: string;
  isPhrase: boolean;
  direction: VocabDirection;
  sourceLang: BookLanguage;
  targetLang: BookLanguage;
  translatedText: string;
  translationPt: string;
  definitionEn: string | null;
  phonetic: string | null;
  partOfSpeech: string | null;
  examples: string[];
  provider?: string;
  cached: boolean;
}

export type ReaderTheme = 'light' | 'sepia' | 'dark';
export type ReaderFontFamily = 'serif' | 'georgia' | 'sans';
export type ReadingMode = 'kindle' | 'book';

export interface ReaderPreferences {
  id: string;
  theme: ReaderTheme;
  reading_mode: ReadingMode;
  font_size: number;
  line_height: number;
  column_width: number;
  font_family: ReaderFontFamily;
  updated_at?: string;
}

export interface BookSearchResult {
  chapterIndex: number;
  chapterTitle: string;
  snippet: string;
  matchText: string;
  charRatio: number;
}

export interface ContextExplanationResult {
  explanation: string;
  example: string | null;
  available: boolean;
  provider: string;
  model?: string;
}

export interface ParsedEpub {
  title: string;
  author: string;
  language: BookLanguage;
  description: string | null;
  coverBlob: Blob | null;
  coverMimeType: string | null;
  toc: TocItem[];
  chapterCount: number;
}

export interface LoadedChapter {
  index: number;
  title: string;
  html: string;
  href: string;
}
