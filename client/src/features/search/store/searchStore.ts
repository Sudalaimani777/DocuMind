import { create } from 'zustand';
import type { DocumentFormat, DocumentGenre, SearchMode, SearchResultItemDTO } from '@documind/shared';

interface SearchState {
  query: string;
  mode: SearchMode;
  format: DocumentFormat | undefined;
  genre: DocumentGenre | undefined;
  tagIds: string[];
  startDate: string;
  endDate: string;
  documentId: string | undefined;
  selectedResult: SearchResultItemDTO | null;
  isCommandPaletteOpen: boolean;
  setQuery: (query: string) => void;
  setMode: (mode: SearchMode) => void;
  setFormat: (format: DocumentFormat | undefined) => void;
  setGenre: (genre: DocumentGenre | undefined) => void;
  setTagIds: (tagIds: string[]) => void;
  toggleTagId: (tagId: string) => void;
  setDateRange: (startDate: string, endDate: string) => void;
  setDocumentId: (documentId: string | undefined) => void;
  setSelectedResult: (result: SearchResultItemDTO | null) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  toggleCommandPalette: () => void;
  hydrateFromParams: (params: {
    query: string;
    mode: SearchMode;
    format?: DocumentFormat;
    genre?: DocumentGenre;
    tagIds?: string[];
    startDate: string;
    endDate: string;
    documentId?: string;
  }) => void;
  resetFilters: () => void;
}

/**
 * Zustand store managing client-side search workbench and Command Palette state.
 */
export const useSearchStore = create<SearchState>((set) => ({
  query: '',
  mode: 'hybrid',
  format: undefined,
  genre: undefined,
  tagIds: [],
  startDate: '',
  endDate: '',
  documentId: undefined,
  selectedResult: null,
  isCommandPaletteOpen: false,

  setQuery: (query) => set({ query }),
  setMode: (mode) => set({ mode }),
  setFormat: (format) => set({ format }),
  setGenre: (genre) => set({ genre }),
  setTagIds: (tagIds) => set({ tagIds }),
  toggleTagId: (tagId) =>
    set((state) => ({
      tagIds: state.tagIds.includes(tagId)
        ? state.tagIds.filter((id) => id !== tagId)
        : [...state.tagIds, tagId],
    })),
  setDateRange: (startDate, endDate) => set({ startDate, endDate }),
  setDocumentId: (documentId) => set({ documentId }),
  setSelectedResult: (selectedResult) => set({ selectedResult }),
  setCommandPaletteOpen: (isCommandPaletteOpen) => set({ isCommandPaletteOpen }),
  toggleCommandPalette: () =>
    set((state) => ({ isCommandPaletteOpen: !state.isCommandPaletteOpen })),

  hydrateFromParams: (params) =>
    set({
      query: params.query,
      mode: params.mode,
      format: params.format,
      genre: params.genre,
      tagIds: params.tagIds ?? [],
      startDate: params.startDate,
      endDate: params.endDate,
      documentId: params.documentId,
    }),

  resetFilters: () =>
    set({
      format: undefined,
      genre: undefined,
      tagIds: [],
      startDate: '',
      endDate: '',
      documentId: undefined,
    }),
}));
