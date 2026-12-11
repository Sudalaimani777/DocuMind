import { describe, it, expect, beforeEach } from 'vitest';
import type { ProcessingJobDTO } from '@documind/shared';
import { useDocumentUploadStore } from '../src/features/documents/stores/useDocumentUploadStore';

describe('useDocumentUploadStore SSE buffering & server sync', () => {
  beforeEach(() => {
    useDocumentUploadStore.setState({
      queue: [],
      pendingSseEvents: [],
      duplicateNotice: null,
      inspectedDocumentId: null,
      deleteTarget: null,
    });
  });

  it('buffers early SSE event arriving before attachServerJobs and applies it immediately on attach', () => {
    const file = new File(['hello'], 'report.pdf', { type: 'application/pdf' });
    const [localId] = useDocumentUploadStore.getState().enqueueUploading([file]);

    // Early SSE event arrives before POST /documents/upload resolves and attachServerJobs runs
    useDocumentUploadStore.getState().applySseEvent({
      jobId: 'job-123',
      documentId: 'doc-123',
      stage: 'EXTRACTING',
      progress: 25,
    });

    // Now upload resolves and attachServerJobs links the local item to the server job
    useDocumentUploadStore.getState().attachServerJobs(
      [localId],
      [
        {
          jobId: 'job-123',
          documentId: 'doc-123',
          originalFilename: 'report.pdf',
        },
      ]
    );

    const item = useDocumentUploadStore.getState().queue.find((q) => q.id === localId);
    expect(item).toBeDefined();
    expect(item?.jobId).toBe('job-123');
    expect(item?.documentId).toBe('doc-123');
    expect(item?.stage).toBe('EXTRACTING');
    expect(item?.progress).toBe(25);
  });

  it('bounds the buffered SSE events to at most 50 entries', () => {
    for (let i = 0; i < 60; i++) {
      useDocumentUploadStore.getState().applySseEvent({
        jobId: `job-${i}`,
        documentId: `doc-${i}`,
        stage: 'EXTRACTING',
        progress: 25,
      });
    }

    const fileOld = new File(['old'], 'old.pdf', { type: 'application/pdf' });
    const fileNew = new File(['new'], 'new.pdf', { type: 'application/pdf' });
    const [oldId, newId] = useDocumentUploadStore
      .getState()
      .enqueueUploading([fileOld, fileNew]);

    useDocumentUploadStore.getState().attachServerJobs(
      [oldId, newId],
      [
        { jobId: 'job-0', documentId: 'doc-0', originalFilename: 'old.pdf' },
        { jobId: 'job-59', documentId: 'doc-59', originalFilename: 'new.pdf' },
      ]
    );

    const queue = useDocumentUploadStore.getState().queue;
    const oldItem = queue.find((q) => q.id === oldId);
    const newItem = queue.find((q) => q.id === newId);

    // job-0 was evicted (>50), so it falls back to QUEUED 5%
    expect(oldItem?.stage).toBe('QUEUED');
    expect(oldItem?.progress).toBe(5);

    // job-59 was retained and applied immediately
    expect(newItem?.stage).toBe('EXTRACTING');
    expect(newItem?.progress).toBe(25);
  });

  it('syncJobsFromServer updates active queue items without regressing stage or progress', () => {
    const file1 = new File(['a'], 'alpha.pdf', { type: 'application/pdf' });
    const file2 = new File(['b'], 'beta.pdf', { type: 'application/pdf' });
    const [id1, id2] = useDocumentUploadStore
      .getState()
      .enqueueUploading([file1, file2]);

    useDocumentUploadStore.getState().attachServerJobs(
      [id1, id2],
      [
        { jobId: 'job-1', documentId: 'doc-1', originalFilename: 'alpha.pdf' },
        { jobId: 'job-2', documentId: 'doc-2', originalFilename: 'beta.pdf' },
      ]
    );

    // Advance item 2 via SSE to EMBEDDING 80%
    useDocumentUploadStore.getState().applySseEvent({
      jobId: 'job-2',
      documentId: 'doc-2',
      stage: 'EMBEDDING',
      progress: 80,
    });

    const serverJobs: ProcessingJobDTO[] = [
      {
        id: 'job-1',
        documentId: 'doc-1',
        status: 'completed',
        stage: 'COMPLETED',
        progress: 100,
        attemptCount: 1,
      },
      {
        id: 'job-2',
        documentId: 'doc-2',
        status: 'active',
        stage: 'EXTRACTING', // Stale server snapshot compared to EMBEDDING 80%
        progress: 30,
        attemptCount: 1,
      },
    ];

    useDocumentUploadStore.getState().syncJobsFromServer(serverJobs);

    const queue = useDocumentUploadStore.getState().queue;
    const item1 = queue.find((q) => q.id === id1);
    const item2 = queue.find((q) => q.id === id2);

    expect(item1?.stage).toBe('COMPLETED');
    expect(item1?.progress).toBe(100);

    // Should NOT regress from EMBEDDING 80% back to EXTRACTING 30%
    expect(item2?.stage).toBe('EMBEDDING');
    expect(item2?.progress).toBe(80);
  });
});
