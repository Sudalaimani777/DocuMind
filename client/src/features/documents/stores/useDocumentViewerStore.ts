import { create } from 'zustand';
import type { CoordinatesDTO } from '@documind/shared';

export interface OpenDocumentViewerParams {
  documentId: string;
  chunkId?: string | null;
  coordinates?: CoordinatesDTO | null;
}

interface DocumentViewerState {
  isOpen: boolean;
  documentId: string | null;
  targetChunkId: string | null;
  targetCoordinates: CoordinatesDTO | null;
  openViewer: (params: OpenDocumentViewerParams) => void;
  closeViewer: () => void;
}

/**
 * Global client-only UI state for the Coordinate-Linked Document Viewer modal.
 */
export const useDocumentViewerStore = create<DocumentViewerState>((set) => ({
  isOpen: false,
  documentId: null,
  targetChunkId: null,
  targetCoordinates: null,

  openViewer: ({ documentId, chunkId = null, coordinates = null }) =>
    set({
      isOpen: true,
      documentId,
      targetChunkId: chunkId,
      targetCoordinates: coordinates,
    }),

  closeViewer: () =>
    set({
      isOpen: false,
      documentId: null,
      targetChunkId: null,
      targetCoordinates: null,
    }),
}));
