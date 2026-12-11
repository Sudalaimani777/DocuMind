import { create } from 'zustand';
import type { DocumentDTO, JobStage, ProcessingJobDTO } from '@documind/shared';

export interface ActiveIngestionItem {
  id: string;
  filename: string;
  fileSize: number;
  jobId?: string;
  documentId?: string;
  stage: JobStage | 'UPLOADING';
  progress: number;
  errorMessage?: string;
}

export interface DuplicateConflictNotice {
  filename: string;
  message: string;
  existingDocumentId?: string;
}

export interface SseProgressEvent {
  jobId: string;
  documentId: string;
  stage: JobStage;
  progress: number;
  errorLog?: string;
}

const MAX_PENDING_SSE_EVENTS = 50;

const STAGE_RANK: Record<JobStage | 'UPLOADING', number> = {
  UPLOADING: 0,
  QUEUED: 1,
  EXTRACTING: 2,
  CHUNKING: 3,
  EMBEDDING: 4,
  COMPLETED: 5,
  FAILED: 5,
};

function isJobStage(stage: string): stage is JobStage {
  return stage !== 'UPLOADING' && stage in STAGE_RANK;
}

function applyProgressUpdate<
  T extends { stage: JobStage | 'UPLOADING'; progress: number; errorMessage?: string }
>(
  current: T,
  incoming: { stage: JobStage; progress: number; errorLog?: string }
): T {
  const currentRank = STAGE_RANK[current.stage];
  const incomingRank = STAGE_RANK[incoming.stage];

  if (incomingRank < currentRank) {
    return current;
  }

  if (incomingRank === currentRank) {
    if (
      (current.stage === 'COMPLETED' || current.stage === 'FAILED') &&
      current.stage !== incoming.stage
    ) {
      return current;
    }
    return {
      ...current,
      progress: Math.max(current.progress, incoming.progress),
      errorMessage: incoming.errorLog ?? current.errorMessage,
    };
  }

  return {
    ...current,
    stage: incoming.stage,
    progress: incoming.progress,
    errorMessage: incoming.errorLog,
  };
}

interface DocumentUploadUiState {
  queue: ActiveIngestionItem[];
  pendingSseEvents: SseProgressEvent[];
  duplicateNotice: DuplicateConflictNotice | null;
  inspectedDocumentId: string | null;
  deleteTarget: DocumentDTO | null;
  enqueueUploading: (files: File[]) => string[];
  updateUploadProgress: (localIds: string[], progress: number) => void;
  attachServerJobs: (
    localIds: string[],
    uploaded: Array<{ jobId: string; documentId: string; originalFilename: string }>
  ) => void;
  markLocalFailure: (localIds: string[], errorMessage: string) => void;
  applySseEvent: (event: SseProgressEvent) => void;
  syncJobsFromServer: (jobs: ProcessingJobDTO[]) => void;
  dismissQueueItem: (id: string) => void;
  setDuplicateNotice: (notice: DuplicateConflictNotice | null) => void;
  openInspector: (documentId: string) => void;
  closeInspector: () => void;
  openDeleteDialog: (doc: DocumentDTO) => void;
  closeDeleteDialog: () => void;
}

export const useDocumentUploadStore = create<DocumentUploadUiState>((set) => ({
  queue: [],
  pendingSseEvents: [],
  duplicateNotice: null,
  inspectedDocumentId: null,
  deleteTarget: null,

  enqueueUploading: (files) => {
    const ids: string[] = [];
    const items: ActiveIngestionItem[] = files.map((file, idx) => {
      const id = `upload-${Date.now()}-${idx}-${file.name}`;
      ids.push(id);
      return {
        id,
        filename: file.name,
        fileSize: file.size,
        stage: 'UPLOADING',
        progress: 0,
      };
    });

    set((state) => ({
      queue: [...items, ...state.queue].slice(0, 10),
    }));
    return ids;
  },

  updateUploadProgress: (localIds, progress) =>
    set((state) => ({
      queue: state.queue.map((item) =>
        localIds.includes(item.id) ? { ...item, progress } : item
      ),
    })),

  attachServerJobs: (localIds, uploaded) =>
    set((state) => {
      let remainingPending = state.pendingSseEvents;
      const queue = state.queue.map((item) => {
        const idx = localIds.indexOf(item.id);
        if (idx === -1 || !uploaded[idx]) return item;

        const job = uploaded[idx];
        let nextItem: ActiveIngestionItem = {
          ...item,
          jobId: job.jobId,
          documentId: job.documentId,
          filename: job.originalFilename,
          stage: 'QUEUED',
          progress: 5,
        };

        const matched = remainingPending.filter(
          (evt) => evt.jobId === job.jobId || evt.documentId === job.documentId
        );
        if (matched.length > 0) {
          remainingPending = remainingPending.filter(
            (evt) => evt.jobId !== job.jobId && evt.documentId !== job.documentId
          );
          for (const evt of matched) {
            nextItem = applyProgressUpdate(nextItem, evt);
          }
        }

        return nextItem;
      });

      return {
        queue,
        pendingSseEvents: remainingPending,
      };
    }),

  markLocalFailure: (localIds, errorMessage) =>
    set((state) => ({
      queue: state.queue.map((item) =>
        localIds.includes(item.id)
          ? { ...item, stage: 'FAILED', errorMessage }
          : item
      ),
    })),

  applySseEvent: (event) =>
    set((state) => {
      const exists = state.queue.some(
        (item) => item.jobId === event.jobId || item.documentId === event.documentId
      );
      if (!exists) {
        const existingIdx = state.pendingSseEvents.findIndex(
          (evt) => evt.jobId === event.jobId || evt.documentId === event.documentId
        );

        let nextEvent = event;
        const filtered =
          existingIdx === -1
            ? state.pendingSseEvents
            : state.pendingSseEvents.filter((_, i) => {
                if (i === existingIdx) {
                  const existing = state.pendingSseEvents[existingIdx];
                  const merged = applyProgressUpdate(
                    {
                      stage: existing.stage,
                      progress: existing.progress,
                      errorMessage: existing.errorLog,
                    },
                    event
                  );
                  nextEvent = {
                    jobId: event.jobId,
                    documentId: event.documentId,
                    stage: isJobStage(merged.stage) ? merged.stage : event.stage,
                    progress: merged.progress,
                    errorLog: merged.errorMessage,
                  };
                  return false;
                }
                return true;
              });

        const nextPending = [...filtered, nextEvent].slice(-MAX_PENDING_SSE_EVENTS);
        return { pendingSseEvents: nextPending };
      }

      return {
        queue: state.queue.map((item) =>
          item.jobId === event.jobId || item.documentId === event.documentId
            ? applyProgressUpdate(item, event)
            : item
        ),
      };
    }),

  syncJobsFromServer: (jobs) =>
    set((state) => {
      if (jobs.length === 0 || state.queue.length === 0) return state;

      return {
        queue: state.queue.map((item) => {
          const matchedJob = jobs.find(
            (job) =>
              (item.jobId && job.id === item.jobId) ||
              (item.documentId && job.documentId === item.documentId)
          );
          if (!matchedJob || !isJobStage(matchedJob.stage)) {
            return item;
          }

          return applyProgressUpdate(
            { ...item, jobId: item.jobId ?? matchedJob.id },
            {
              stage: matchedJob.stage,
              progress: matchedJob.progress,
              errorLog: matchedJob.errorLog,
            }
          );
        }),
      };
    }),

  dismissQueueItem: (id) =>
    set((state) => ({
      queue: state.queue.filter((item) => item.id !== id),
    })),

  setDuplicateNotice: (notice) => set({ duplicateNotice: notice }),
  openInspector: (documentId) => set({ inspectedDocumentId: documentId }),
  closeInspector: () => set({ inspectedDocumentId: null }),
  openDeleteDialog: (doc) => set({ deleteTarget: doc }),
  closeDeleteDialog: () => set({ deleteTarget: null }),
}));
