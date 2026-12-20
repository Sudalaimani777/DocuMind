import type {
  ApiResponse,
  CreateTagInput,
  DocumentChunkDTO,
  DocumentDTO,
  DocumentFormat,
  DocumentGenre,
  DocumentStatus,
  ProcessingJobDTO,
  ReprocessDocumentInput,
  TagDTO,
  UpdateDocumentInput,
} from '@documind/shared';
import { apiClient } from '../../../core/api/client';

export interface ListDocumentsParams {
  page?: number;
  limit?: number;
  fileType?: DocumentFormat;
  status?: DocumentStatus;
  genre?: DocumentGenre;
  tagId?: string;
}

export interface PaginatedDocumentsResponse {
  items: DocumentDTO[];
  pagination: {
    totalItems: number;
    totalPages: number;
    currentPage: number;
    limit: number;
  };
}

export interface UploadedDocumentItem {
  documentId: string;
  jobId: string;
  originalFilename: string;
  fileType: string;
  fileSize: number;
  status: string;
}

export interface DocumentDetailResponse {
  document: DocumentDTO;
  chunks: DocumentChunkDTO[];
}

export async function fetchDocuments(
  params: ListDocumentsParams
): Promise<PaginatedDocumentsResponse> {
  const response = await apiClient.get<ApiResponse<PaginatedDocumentsResponse>>(
    '/documents',
    { params }
  );
  return response.data.data;
}

export async function fetchDocumentDetail(
  documentId: string
): Promise<DocumentDetailResponse> {
  const response = await apiClient.get<ApiResponse<DocumentDetailResponse>>(
    `/documents/${documentId}`
  );
  return response.data.data;
}

export async function uploadDocuments(
  files: File[],
  onUploadProgress?: (percent: number) => void
): Promise<UploadedDocumentItem[]> {
  const formData = new FormData();
  for (const file of files) {
    formData.append('files', file);
  }

  const response = await apiClient.post<
    ApiResponse<{ items: UploadedDocumentItem[] }>
  >('/documents/upload', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (evt) => {
      if (evt.total && evt.total > 0) {
        onUploadProgress?.(Math.round((evt.loaded * 100) / evt.total));
      }
    },
  });

  return response.data.data.items;
}

export async function deleteDocument(documentId: string): Promise<string> {
  const response = await apiClient.delete<ApiResponse<{ deletedId: string }>>(
    `/documents/${documentId}`
  );
  return response.data.data.deletedId;
}

export async function updateDocument(
  documentId: string,
  payload: UpdateDocumentInput
): Promise<DocumentDTO> {
  const response = await apiClient.patch<ApiResponse<DocumentDTO>>(
    `/documents/${documentId}`,
    payload
  );
  return response.data.data;
}

export async function fetchTags(): Promise<TagDTO[]> {
  const response = await apiClient.get<ApiResponse<TagDTO[]>>('/tags');
  return Array.isArray(response.data.data) ? response.data.data : [];
}

export async function createTag(payload: CreateTagInput): Promise<TagDTO> {
  const response = await apiClient.post<ApiResponse<TagDTO>>('/tags', payload);
  return response.data.data;
}

export async function deleteTag(tagId: string): Promise<string> {
  const response = await apiClient.delete<ApiResponse<{ deletedId: string }>>(
    `/tags/${tagId}`
  );
  return response.data.data.deletedId;
}

export async function assignDocumentTags(
  documentId: string,
  tagIds: string[]
): Promise<TagDTO[]> {
  const response = await apiClient.put<ApiResponse<{ documentId: string; tags: TagDTO[] } | TagDTO[]>>(
    `/documents/${documentId}/tags`,
    { tagIds }
  );
  const data = response.data.data;
  return Array.isArray(data) ? data : data.tags;
}

export async function retryProcessingJob(jobId: string): Promise<void> {
  await apiClient.post(`/jobs/${jobId}/retry`);
}

export interface ReprocessDocumentResponse {
  jobId: string;
  documentId: string;
  status: string;
  originalFilename: string;
  fileType: string;
  fileSize: number;
}

export async function reprocessDocument(
  documentId: string,
  payload: ReprocessDocumentInput
): Promise<ReprocessDocumentResponse> {
  const response = await apiClient.post<ApiResponse<ReprocessDocumentResponse>>(
    `/documents/${documentId}/reprocess`,
    payload
  );
  return response.data.data;
}

export interface PaginatedJobsResponse {
  items: ProcessingJobDTO[];
  pagination: {
    totalItems: number;
    totalPages: number;
    currentPage: number;
    limit: number;
  };
}

export interface ListJobsParams {
  page?: number;
  limit?: number;
}

export async function fetchProcessingJobs(
  params: ListJobsParams = {}
): Promise<PaginatedJobsResponse> {
  const response = await apiClient.get<ApiResponse<PaginatedJobsResponse>>(
    '/jobs',
    { params }
  );
  return response.data.data;
}
