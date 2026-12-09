import { z } from 'zod';
import { documentFormatSchema, paginationSchema } from '@documind/shared';

export const listDocumentsQuerySchema = paginationSchema.extend({
  fileType: documentFormatSchema.optional(),
  status: z.enum(['pending', 'processing', 'completed', 'failed']).optional(),
});

export type ListDocumentsQuery = z.infer<typeof listDocumentsQuerySchema>;

export const rawDocumentQuerySchema = z.object({
  download: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export type RawDocumentQuery = z.infer<typeof rawDocumentQuerySchema>;
