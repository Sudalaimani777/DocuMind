import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { toast } from '../../../components/ui/toast';
import type {
  ApiErrorResponse,
  CreateTagInput,
  JobStage,
  ReprocessDocumentInput,
  UpdateDocumentInput,
} from '@documind/shared';
import { extractApiErrorMessage } from '../../../core/api/client';
import { useAuthStore } from '../../../core/store/authStore';
import {
  assignDocumentTags,
  createTag,
  deleteDocument,
  deleteTag,
  fetchDocumentDetail,
  fetchDocuments,
  fetchProcessingJobs,
  fetchTags,
  reprocessDocument,
  retryProcessingJob,
  updateDocument,
  uploadDocuments,
  type ListDocumentsParams,
  type ListJobsParams,
} from '../api/documents.api';
import { useDocumentUploadStore } from '../stores/useDocumentUploadStore';

export const documentQueryKeys = {
  all: ['documents'] as const,
  list: (filters: ListDocumentsParams) =>
    [...documentQueryKeys.all, 'list', filters] as const,
  detail: (id: string) => [...documentQueryKeys.all, 'detail', id] as const,
};

export const tagQueryKeys = {
  all: ['tags'] as const,
  list: () => [...tagQueryKeys.all, 'list'] as const,
};

export const jobQueryKeys = {
  all: ['jobs'] as const,
  list: (params: ListJobsParams) => [...jobQueryKeys.all, 'list', params] as const,
};

export function useDocumentsQuery(filters: ListDocumentsParams) {
  return useQuery({
    queryKey: documentQueryKeys.list(filters),
    queryFn: () => fetchDocuments(filters),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: (query) => {
      const items = query.state.data?.items;
      if (!items) return false;
      return items.some((doc) => doc.status === 'pending' || doc.status === 'processing')
        ? 4000
        : false;
    },
  });
}

export function useDocumentDetailQuery(documentId: string | null) {
  return useQuery({
    queryKey: documentQueryKeys.detail(documentId ?? ''),
    queryFn: () => fetchDocumentDetail(documentId!),
    enabled: Boolean(documentId),
  });
}

export function useUploadDocumentsMutation() {
  const queryClient = useQueryClient();
  const enqueueUploading = useDocumentUploadStore((s) => s.enqueueUploading);
  const updateUploadProgress = useDocumentUploadStore((s) => s.updateUploadProgress);
  const attachServerJobs = useDocumentUploadStore((s) => s.attachServerJobs);
  const markLocalFailure = useDocumentUploadStore((s) => s.markLocalFailure);
  const setDuplicateNotice = useDocumentUploadStore((s) => s.setDuplicateNotice);

  return useMutation({
    mutationFn: async (files: File[]) => {
      setDuplicateNotice(null);
      const localIds = enqueueUploading(files);

      try {
        const uploaded = await uploadDocuments(files, (percent) => {
          updateUploadProgress(localIds, percent);
        });
        attachServerJobs(localIds, uploaded);
        return uploaded;
      } catch (err) {
        const message = extractApiErrorMessage(err, 'Upload failed.');
        if (err instanceof AxiosError && err.response?.status === 409) {
          const data = err.response.data as Partial<ApiErrorResponse> | undefined;
          const details = data?.error?.details as
            | { existingDocumentId?: string; originalFilename?: string }
            | undefined;
          setDuplicateNotice({
            filename: details?.originalFilename ?? files[0]?.name ?? 'Document',
            message,
            existingDocumentId: details?.existingDocumentId,
          });
          markLocalFailure(localIds, 'Duplicate file skipped');
        } else {
          markLocalFailure(localIds, message);
        }
        throw err;
      }
    },
    onSuccess: (items) => {
      toast.success(
        `${items.length} ${items.length === 1 ? 'file' : 'files'} uploaded and processing.`
      );
      void queryClient.invalidateQueries({ queryKey: documentQueryKeys.all });
    },
    onError: (err) => {
      if (err instanceof AxiosError && err.response?.status === 409) {
        toast.warning('Duplicate document detected.');
        return;
      }
      toast.error(extractApiErrorMessage(err, 'Failed to upload documents.'));
    },
  });
}

export function useDeleteDocumentMutation() {
  const queryClient = useQueryClient();
  const closeDeleteDialog = useDocumentUploadStore((s) => s.closeDeleteDialog);

  return useMutation({
    mutationFn: (documentId: string) => deleteDocument(documentId),
    onSuccess: () => {
      toast.success('Document deleted.');
      closeDeleteDialog();
      void queryClient.invalidateQueries({ queryKey: documentQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: tagQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, 'Failed to delete document.'));
    },
  });
}

export function useTagsQuery() {
  return useQuery({
    queryKey: tagQueryKeys.list(),
    queryFn: () => fetchTags(),
    staleTime: 30_000,
  });
}

export function useCreateTagMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateTagInput) => createTag(payload),
    onSuccess: () => {
      toast.success('Tag created.');
      void queryClient.invalidateQueries({ queryKey: tagQueryKeys.all });
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, 'Failed to create tag.'));
    },
  });
}

export function useDeleteTagMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (tagId: string) => deleteTag(tagId),
    onSuccess: () => {
      toast.success('Tag deleted.');
      void queryClient.invalidateQueries({ queryKey: tagQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: documentQueryKeys.all });
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, 'Failed to delete tag.'));
    },
  });
}

export function useUpdateDocumentMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      documentId,
      payload,
    }: {
      documentId: string;
      payload: UpdateDocumentInput;
    }) => updateDocument(documentId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, 'Failed to update document.'));
    },
  });
}

export function useAssignDocumentTagsMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      documentId,
      tagIds,
    }: {
      documentId: string;
      tagIds: string[];
    }) => assignDocumentTags(documentId, tagIds),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: documentQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: tagQueryKeys.all });
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, 'Failed to update document tags.'));
    },
  });
}

export function useProcessingJobsQuery(params: ListJobsParams = { page: 1, limit: 20 }) {
  return useQuery({
    queryKey: jobQueryKeys.list(params),
    queryFn: () => fetchProcessingJobs(params),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchInterval: (query) => {
      const items = query.state.data?.items;
      if (!items) return false;
      return items.some(
        (job) =>
          job.status === 'queued' ||
          job.status === 'active' ||
          (job.stage !== 'COMPLETED' && job.stage !== 'FAILED')
      )
        ? 4000
        : false;
    },
  });
}

export function useRetryJobMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (jobId: string) => retryProcessingJob(jobId),
    onSuccess: () => {
      toast.success('Job re-queued for processing.');
      void queryClient.invalidateQueries({ queryKey: jobQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: documentQueryKeys.all });
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, 'Failed to retry processing job.'));
    },
  });
}

export function useReprocessDocumentMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      documentId,
      payload,
    }: {
      documentId: string;
      payload: ReprocessDocumentInput;
    }) => reprocessDocument(documentId, payload),
    onSuccess: (result) => {
      useDocumentUploadStore.setState((state) => ({
        queue: [
          {
            id: `reprocess-${result.jobId}-${Date.now()}`,
            filename: result.originalFilename,
            fileSize: result.fileSize,
            jobId: result.jobId,
            documentId: result.documentId,
            stage: 'QUEUED' as const,
            progress: 5,
          },
          ...state.queue.filter(
            (item) =>
              item.jobId !== result.jobId && item.documentId !== result.documentId
          ),
        ].slice(0, 10),
      }));
      toast.success(`OCR re-processing queued for ${result.originalFilename}.`);
      void queryClient.invalidateQueries({ queryKey: documentQueryKeys.all });
      void queryClient.invalidateQueries({ queryKey: jobQueryKeys.all });
    },
    onError: (err) => {
      toast.error(extractApiErrorMessage(err, 'Failed to start OCR re-processing.'));
    },
  });
}

interface SseProgressPayload {
  jobId: string;
  documentId: string;
  stage: JobStage;
  progress: number;
  errorLog?: string;
}

/**
 * Subscribes to /api/v1/processing/events for real-time BullMQ stage updates
 * and invalidates document queries upon completion or failure.
 * Also runs a 3000ms fallback poll against GET /jobs while any queue item is active.
 */
export function useProcessingEvents(): void {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const queryClient = useQueryClient();
  const applySseEvent = useDocumentUploadStore((s) => s.applySseEvent);
  const hasActiveQueueItems = useDocumentUploadStore((s) =>
    s.queue.some((item) => item.stage !== 'COMPLETED' && item.stage !== 'FAILED')
  );

  useEffect(() => {
    if (!isAuthenticated || typeof EventSource === 'undefined') {
      return;
    }

    const baseUrl = import.meta.env.VITE_API_URL || '/api/v1';
    const source = new EventSource(`${baseUrl}/processing/events`, {
      withCredentials: true,
    });

    const handleProgress = (evt: MessageEvent<string>) => {
      try {
        const payload = JSON.parse(evt.data) as SseProgressPayload;
        applySseEvent(payload);

        if (payload.stage === 'COMPLETED' || payload.stage === 'FAILED') {
          void queryClient.invalidateQueries({ queryKey: documentQueryKeys.all });
          void queryClient.invalidateQueries({ queryKey: jobQueryKeys.all });
          void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        }
      } catch {
        // Ignore malformed SSE payloads
      }
    };

    source.addEventListener('progress', handleProgress as EventListener);

    return () => {
      source.removeEventListener('progress', handleProgress as EventListener);
      source.close();
    };
  }, [isAuthenticated, applySseEvent, queryClient]);

  useEffect(() => {
    if (!isAuthenticated || !hasActiveQueueItems) {
      return;
    }

    let cancelled = false;

    const intervalId = setInterval(async () => {
      const prevActiveIds = new Set(
        useDocumentUploadStore
          .getState()
          .queue.filter((item) => item.stage !== 'COMPLETED' && item.stage !== 'FAILED')
          .map((item) => item.id)
      );

      if (prevActiveIds.size === 0) {
        return;
      }

      try {
        const res = await fetchProcessingJobs({ limit: 20 });
        if (cancelled) return;

        useDocumentUploadStore.getState().syncJobsFromServer(res.items);

        const transitioned = useDocumentUploadStore
          .getState()
          .queue.some(
            (item) =>
              prevActiveIds.has(item.id) &&
              (item.stage === 'COMPLETED' || item.stage === 'FAILED')
          );

        if (transitioned) {
          void queryClient.invalidateQueries({ queryKey: documentQueryKeys.all });
          void queryClient.invalidateQueries({ queryKey: jobQueryKeys.all });
          void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        }
      } catch {
        // Ignore transient polling errors; SSE or next interval will recover
      }
    }, 3000);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
    };
  }, [isAuthenticated, hasActiveQueueItems, queryClient]);
}
