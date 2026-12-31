'use client';

import { useEffect, useRef, useState } from 'react';
import type { EpubReaderEngine } from '@/lib/epub';
import type { BookSearchResult } from '@/types/reader';

export function useBookSearch(
  engineRef: React.RefObject<EpubReaderEngine | null>,
  searchOpen: boolean
) {
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<BookSearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!searchOpen) return;
    const engine = engineRef.current;
    if (!engine) return;
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) return;

    let active = true;
    const timer = setTimeout(() => {
      setSearching(true);
      void engine.searchBook(trimmed).then((hits) => {
        if (active) {
          setSearchResults(hits);
          setSearching(false);
        }
      });
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery, searchOpen, engineRef]);

  useEffect(() => {
    if (searchOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 60);
    }
  }, [searchOpen]);

  const updateQuery = (next: string) => {
    setSearchQuery(next);
    if (next.trim().length < 2) {
      setSearchResults([]);
      setSearching(false);
    }
  };

  return {
    searchInputRef,
    searchQuery,
    searchResults,
    searching,
    updateQuery,
  };
}
