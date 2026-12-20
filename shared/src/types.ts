export type DocumentFormat = 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'md' | 'txt' | 'csv';

export type DocumentGenre =
  | 'Technology'
  | 'Science'
  | 'Finance'
  | 'Legal'
  | 'Operations'
  | 'General';

export type DocumentStatus = 'pending' | 'processing' | 'completed' | 'failed';

export type JobStatus = 'queued' | 'active' | 'completed' | 'failed';

export type JobStage =
  | 'QUEUED'
  | 'EXTRACTING'
  | 'CHUNKING'
  | 'EMBEDDING'
  | 'COMPLETED'
  | 'FAILED';

export interface UserDTO {
  id: string;
  name: string;
  organization: string;
  email: string;
  avatarUrl?: string | null;
  coverUrl?: string | null;
  createdAt: string;
}

export interface TagDTO {
  id: string;
  name: string;
  color: string;
  createdAt: string;
  documentCount?: number;
}

export interface DocumentDTO {
  id: string;
  userId: string;
  title: string;
  originalFilename: string;
  fileType: string;
  fileSize: number;
  genre?: DocumentGenre;
  status: string;
  chunkCount: number;
  storageUrl: string;
  createdAt: string;
  tags?: TagDTO[];
  metadata?: Record<string, unknown>;
}

export interface CoordinatesDTO {
  pageNumber?: number;
  sheetName?: string;
  rowStart?: number;
  rowEnd?: number;
  slideNumber?: number;
  section?: string;
  lineStart?: number;
  lineEnd?: number;
  isOcr?: boolean;
}

export interface DocumentChunkDTO {
  id: string;
  documentId: string;
  chunkIndex: number;
  content: string;
  coordinates: CoordinatesDTO;
}

export interface ProcessingJobDTO {
  id: string;
  documentId: string;
  originalFilename?: string;
  fileType?: string;
  status: string;
  stage: string;
  progress: number;
  attemptCount: number;
  errorLog?: string;
  createdAt?: string;
  startedAt?: string | null;
  completedAt?: string | null;
}

export interface ApiResponse<T> {
  success: true;
  data: T;
  message?: string;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  timestamp: string;
}

export type SearchMode = 'hybrid' | 'semantic' | 'keyword';

export type SearchMatchType = 'lexical' | 'semantic' | 'hybrid';

export interface SearchResultItemDTO {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  originalFilename: string;
  fileType: DocumentFormat;
  genre?: DocumentGenre;
  storageUrl: string;
  chunkIndex: number;
  content: string;
  snippet: string;
  coordinates: CoordinatesDTO;
  score: number;
  lexicalScore?: number;
  semanticScore?: number;
  matchType: SearchMatchType;
}

export interface SearchResponseDTO {
  query: string;
  mode: SearchMode;
  activeMode: SearchMode;
  degraded: boolean;
  totalResults: number;
  tookMs: number;
  results: SearchResultItemDTO[];
}

export type ChatRole = 'user' | 'assistant';

export interface CitationDTO {
  index: number;
  badge: string;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  fileType: string;
  similarity: number;
  coordinates: CoordinatesDTO;
  excerpt: string;
}

export interface ChatSessionDTO {
  id: string;
  userId: string;
  documentId: string | null;
  documentTitle: string | null;
  title: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export type RagFeedbackValue = 'up' | 'down' | null;

export interface ChatMessageDTO {
  id: string;
  sessionId: string;
  role: ChatRole;
  content: string;
  citations: CitationDTO[];
  feedback?: RagFeedbackValue;
  createdAt: string;
}

export type OcrLanguage =
  | 'eng'
  | 'tam'
  | 'hin'
  | 'spa'
  | 'fra'
  | 'deu'
  | 'jpn'
  | 'chi_sim'
  | 'ara'
  | 'por';

export type AIProviderType = 'ollama' | 'gemini';

export type DiagnosticProviderType = AIProviderType | 'cloudinary';

export interface WorkspaceSettingsDTO {
  userId: string;
  activeAiProvider: AIProviderType;
  chunkSize: number;
  chunkOverlap: number;
  ocrLanguage?: OcrLanguage;
  updatedAt: string;
}

export interface ConnectionTestResultDTO {
  provider: DiagnosticProviderType;
  status: 'connected' | 'error';
  latencyMs: number;
  model?: string;
  message?: string;
}

export type HealthServiceStatus = 'ok' | 'degraded' | 'down';

export interface HealthSubsystemCheckDTO {
  status: 'ok' | 'down';
  latencyMs: number;
}

export interface HealthDiagnosticsDTO {
  status: HealthServiceStatus;
  uptimeSeconds: number;
  timestamp: string;
  services: {
    postgres: HealthSubsystemCheckDTO & { pgvector: boolean };
    redis: HealthSubsystemCheckDTO;
  };
}

export interface DashboardFormatDistributionDTO {
  pdf: number;
  docx: number;
  xlsx: number;
  pptx: number;
  md: number;
  txt: number;
  csv: number;
}

export interface DashboardQueueMetricsDTO {
  queued: number;
  active: number;
  failed: number;
  activeJobs: ProcessingJobDTO[];
}

export type DashboardGenreDistributionDTO = Record<DocumentGenre, number>;

export interface DashboardStatsDTO {
  totalDocuments: number;
  totalChunks: number;
  totalStorageBytes: number;
  formatDistribution: DashboardFormatDistributionDTO;
  genreDistribution: DashboardGenreDistributionDTO;
  queueMetrics: DashboardQueueMetricsDTO;
}

export type DashboardActivityType = 'upload' | 'chat';

export interface DashboardActivityItemDTO {
  id: string;
  type: DashboardActivityType;
  title: string;
  status: string;
  subtitle: string;
  timestamp: string;
}

export interface RagAnalyticsDailyPointDTO {
  date: string;
  queries: number;
  grounded: number;
  refusals: number;
}

export interface RagAnalyticsDTO {
  totalQueries: number;
  groundedRatePercent: number;
  refusalRatePercent: number;
  avgSimilarityPercent: number;
  avgFirstTokenMs: number;
  avgTotalMs: number;
  feedback: {
    up: number;
    down: number;
    satisfactionPercent: number | null;
  };
  providerBreakdown: {
    ollama: number;
    gemini: number;
  };
  dailyTrend: RagAnalyticsDailyPointDTO[];
}

export interface BookmarkDTO {
  id: string;
  userId: string;
  chunkId: string;
  documentId: string;
  documentTitle: string;
  originalFilename: string;
  fileType: DocumentFormat;
  coordinates: CoordinatesDTO;
  content: string;
  note?: string | null;
  createdAt: string;
}
