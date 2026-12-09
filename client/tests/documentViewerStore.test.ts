import { beforeEach, describe, expect, it } from 'vitest';
import type { CoordinatesDTO } from '@documind/shared';
import { useDocumentViewerStore } from '../src/features/documents/stores/useDocumentViewerStore';

describe('useDocumentViewerStore', () => {
  beforeEach(() => {
    useDocumentViewerStore.getState().closeViewer();
  });

  it('starts closed with null documentId, targetChunkId, and targetCoordinates', () => {
    const state = useDocumentViewerStore.getState();

    expect(state.isOpen).toBe(false);
    expect(state.documentId).toBeNull();
    expect(state.targetChunkId).toBeNull();
    expect(state.targetCoordinates).toBeNull();
  });

  it('openViewer sets isOpen, documentId, targetChunkId, and targetCoordinates', () => {
    const coordinates: CoordinatesDTO = {
      pageNumber: 4,
      section: 'Revenue',
    };

    useDocumentViewerStore.getState().openViewer({
      documentId: 'doc-123',
      chunkId: 'chunk-456',
      coordinates,
    });

    const state = useDocumentViewerStore.getState();
    expect(state.isOpen).toBe(true);
    expect(state.documentId).toBe('doc-123');
    expect(state.targetChunkId).toBe('chunk-456');
    expect(state.targetCoordinates).toEqual(coordinates);
  });

  it('openViewer defaults optional chunkId and coordinates to null', () => {
    useDocumentViewerStore.getState().openViewer({
      documentId: 'doc-only',
    });

    const state = useDocumentViewerStore.getState();
    expect(state.isOpen).toBe(true);
    expect(state.documentId).toBe('doc-only');
    expect(state.targetChunkId).toBeNull();
    expect(state.targetCoordinates).toBeNull();
  });

  it('closeViewer resets isOpen, documentId, targetChunkId, and targetCoordinates', () => {
    useDocumentViewerStore.getState().openViewer({
      documentId: 'doc-123',
      chunkId: 'chunk-456',
      coordinates: { slideNumber: 2 },
    });

    useDocumentViewerStore.getState().closeViewer();

    const state = useDocumentViewerStore.getState();
    expect(state.isOpen).toBe(false);
    expect(state.documentId).toBeNull();
    expect(state.targetChunkId).toBeNull();
    expect(state.targetCoordinates).toBeNull();
  });
});
