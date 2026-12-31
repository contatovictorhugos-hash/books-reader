import type { ReaderPreferences } from '@/types/reader';
import { getSupabaseClient } from '@/lib/supabase';

const STORAGE_KEY = 'index-reader-prefs-v1';
const LEGACY_STORAGE_KEY = 'folio-reader-prefs-v1';

export const DEFAULT_PREFERENCES: ReaderPreferences = {
  id: 'default',
  theme: 'light',
  reading_mode: 'kindle',
  font_size: 19,
  line_height: 1.75,
  column_width: 680,
  font_family: 'serif',
};

export function loadLocalPreferences(): ReaderPreferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ??
      window.localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<ReaderPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      reading_mode: parsed.reading_mode === 'book' ? 'book' : 'kindle',
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function saveLocalPreferences(prefs: ReaderPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function applyThemeAttribute(theme: ReaderPreferences['theme']): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
}

export async function fetchRemotePreferences(userId?: string | null): Promise<ReaderPreferences> {
  if (!userId) return loadLocalPreferences();
  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('reader_preferences')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !data) return loadLocalPreferences();
    const prefs: ReaderPreferences = {
      id: data.user_id,
      theme: data.theme,
      reading_mode: data.reading_mode === 'book' ? 'book' : 'kindle',
      font_size: data.font_size,
      line_height: data.line_height,
      column_width: data.column_width,
      font_family: data.font_family,
      updated_at: data.updated_at,
    };
    saveLocalPreferences(prefs);
    return prefs;
  } catch {
    return loadLocalPreferences();
  }
}

export async function saveRemotePreferences(
  prefs: ReaderPreferences,
  userId?: string | null
): Promise<void> {
  saveLocalPreferences(prefs);
  if (!userId) return;
  try {
    const supabase = getSupabaseClient();
    await supabase.from('reader_preferences').upsert(
      {
        user_id: userId,
        theme: prefs.theme,
        reading_mode: prefs.reading_mode,
        font_size: prefs.font_size,
        line_height: prefs.line_height,
        column_width: prefs.column_width,
        font_family: prefs.font_family,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
  } catch {
    // Silently keep local preference if network fails
  }
}
