import { z } from 'zod';
import type { OcrLanguage } from './types.js';

export const OCR_LANGUAGE_OPTIONS: ReadonlyArray<{ code: OcrLanguage; label: string }> = [
  { code: 'eng', label: 'English' },
  { code: 'tam', label: 'Tamil' },
  { code: 'hin', label: 'Hindi' },
  { code: 'spa', label: 'Spanish' },
  { code: 'fra', label: 'French' },
  { code: 'deu', label: 'German' },
  { code: 'jpn', label: 'Japanese' },
  { code: 'chi_sim', label: 'Simplified Chinese' },
  { code: 'ara', label: 'Arabic' },
  { code: 'por', label: 'Portuguese' },
] as const;

export const ocrLanguageSchema = z.enum([
  'eng',
  'tam',
  'hin',
  'spa',
  'fra',
  'deu',
  'jpn',
  'chi_sim',
  'ara',
  'por',
]);

export const signupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must not exceed 100 characters'),
  organization: z
    .string()
    .trim()
    .min(1, 'Organization is required')
    .max(150, 'Organization must not exceed 150 characters'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Invalid email address')
    .max(255, 'Email must not exceed 255 characters'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(100, 'Password must not exceed 100 characters'),
});

export const signinSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Invalid email address'),
  password: z
    .string()
    .min(1, 'Password is required'),
});

export const documentUploadQuerySchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Title cannot be blank')
    .max(255, 'Title must not exceed 255 characters')
    .optional(),
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const uuidParamSchema = z.object({
  id: z.string().uuid('Invalid UUID format'),
});

export const documentFormatSchema = z.enum([
  'pdf',
  'docx',
  'xlsx',
  'pptx',
  'md',
  'txt',
  'csv',
]);

export const documentGenreSchema = z.enum([
  'Technology',
  'Science',
  'Finance',
  'Legal',
  'Operations',
  'General',
]);

export const aiProviderSchema = z.enum(['ollama', 'gemini']);

export const searchModeSchema = z.enum(['hybrid', 'semantic', 'keyword']).default('hybrid');

const normalizeTagIds = (val: unknown): unknown => {
  if (val === undefined || val === null || val === '') return undefined;
  if (typeof val === 'string') {
    const parts = val
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    return parts.length > 0 ? parts : undefined;
  }
  return val;
};

export const searchQuerySchema = z
  .object({
    q: z
      .string()
      .trim()
      .min(1, 'Search query is required')
      .max(300, 'Search query must not exceed 300 characters'),
    mode: searchModeSchema,
    format: documentFormatSchema.optional(),
    genre: documentGenreSchema.optional(),
    tagIds: z.preprocess(
      normalizeTagIds,
      z.array(z.string().uuid('Invalid tagId UUID')).max(20, 'Maximum 20 tags allowed').optional()
    ),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
    documentId: z.string().uuid('Invalid documentId UUID').optional(),
    limit: z.coerce.number().int().min(1).max(50).default(10),
  })
  .refine(
    (data) => !data.startDate || !data.endDate || data.endDate >= data.startDate,
    { message: 'endDate must be on or after startDate', path: ['endDate'] }
  );

export const ragChatRequestSchema = z.object({
  query: z
    .string()
    .trim()
    .min(1, 'Query is required')
    .max(2000, 'Query must not exceed 2000 characters'),
  sessionId: z.string().uuid('Invalid sessionId UUID').optional(),
  documentId: z.string().uuid('Invalid documentId UUID').optional(),
  provider: aiProviderSchema.optional(),
});

export const chatSessionsQuerySchema = paginationSchema;

export const diagnosticProviderSchema = z.enum(['ollama', 'gemini', 'cloudinary']);

export const updateSettingsSchema = z
  .object({
    activeAiProvider: aiProviderSchema,
    chunkSize: z.coerce
      .number()
      .int('Chunk size must be an integer')
      .min(200, 'Chunk size must be at least 200')
      .max(4000, 'Chunk size must not exceed 4000'),
    chunkOverlap: z.coerce
      .number()
      .int('Chunk overlap must be an integer')
      .min(0, 'Chunk overlap must be at least 0'),
    ocrLanguage: ocrLanguageSchema.optional(),
  })
  .refine((data) => data.chunkOverlap < data.chunkSize, {
    message: 'chunkOverlap must be strictly less than chunkSize',
    path: ['chunkOverlap'],
  })
  .refine((data) => data.chunkOverlap <= Math.floor(data.chunkSize * 0.5), {
    message: 'chunkOverlap must not exceed 50% of chunkSize',
    path: ['chunkOverlap'],
  });

export const testConnectionSchema = z.object({
  provider: diagnosticProviderSchema,
});

export const ragFeedbackValueSchema = z.enum(['up', 'down']).nullable();

export const ragFeedbackRequestSchema = z.object({
  feedback: ragFeedbackValueSchema,
});

export const updateProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must not exceed 100 characters'),
  organization: z
    .string()
    .trim()
    .min(1, 'Organization is required')
    .max(150, 'Organization must not exceed 150 characters'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Invalid email address')
    .max(255, 'Email must not exceed 255 characters'),
});

export const tagColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Invalid hex color')
  .default('#6A6A6A');

export const createTagSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Tag name is required')
    .max(50, 'Tag name must not exceed 50 characters'),
  color: tagColorSchema,
});

export const updateDocumentSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Title cannot be blank')
      .max(255, 'Title must not exceed 255 characters')
      .optional(),
    genre: documentGenreSchema.optional(),
  })
  .refine((data) => data.title !== undefined || data.genre !== undefined, {
    message: 'At least one of title or genre must be provided',
  });

export const assignDocumentTagsSchema = z.object({
  tagIds: z
    .array(z.string().uuid('Invalid tagId UUID'))
    .max(20, 'A document can have at most 20 tags'),
});

export const createBookmarkSchema = z.object({
  chunkId: z.string().uuid('Invalid chunkId UUID'),
  note: z
    .string()
    .trim()
    .max(500, 'Note must not exceed 500 characters')
    .optional(),
});

export const bookmarksQuerySchema = paginationSchema;

export const reprocessDocumentSchema = z.object({
  ocrLanguage: ocrLanguageSchema.optional(),
  maxPages: z.coerce.number().int().min(1).max(100).optional(),
  forceOcr: z.boolean().optional(),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type SigninInput = z.infer<typeof signinSchema>;
export type DocumentUploadQuery = z.infer<typeof documentUploadQuerySchema>;
export type PaginationQuery = z.infer<typeof paginationSchema>;
export type UuidParam = z.infer<typeof uuidParamSchema>;
export type SearchQueryInput = z.infer<typeof searchQuerySchema>;
export type RagChatRequestInput = z.infer<typeof ragChatRequestSchema>;
export type ChatSessionsQueryInput = z.infer<typeof chatSessionsQuerySchema>;
export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
export type TestConnectionInput = z.infer<typeof testConnectionSchema>;
export type RagFeedbackRequestInput = z.infer<typeof ragFeedbackRequestSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type CreateTagInput = z.infer<typeof createTagSchema>;
export type UpdateDocumentInput = z.infer<typeof updateDocumentSchema>;
export type AssignDocumentTagsInput = z.infer<typeof assignDocumentTagsSchema>;
export type CreateBookmarkInput = z.infer<typeof createBookmarkSchema>;
export type BookmarksQueryInput = z.infer<typeof bookmarksQuerySchema>;
export type ReprocessDocumentInput = z.infer<typeof reprocessDocumentSchema>;
