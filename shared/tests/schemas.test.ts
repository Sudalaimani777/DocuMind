import { describe, it, expect } from 'vitest';
import {
  signupSchema,
  signinSchema,
  documentUploadQuerySchema,
  paginationSchema,
  uuidParamSchema,
  documentFormatSchema,
  searchQuerySchema,
  ragChatRequestSchema,
  chatSessionsQuerySchema,
  updateSettingsSchema,
  testConnectionSchema,
  ragFeedbackRequestSchema,
  tagColorSchema,
  createTagSchema,
  updateDocumentSchema,
  assignDocumentTagsSchema,
  createBookmarkSchema,
  bookmarksQuerySchema,
  ocrLanguageSchema,
  OCR_LANGUAGE_OPTIONS,
  reprocessDocumentSchema,
} from '../src/schemas.js';
import type {
  UserDTO,
  DocumentDTO,
  DocumentChunkDTO,
  CoordinatesDTO,
  ProcessingJobDTO,
  ApiResponse,
  ApiErrorResponse,
  TagDTO,
  SearchResultItemDTO,
  BookmarkDTO,
  OcrLanguage,
  WorkspaceSettingsDTO,
} from '../src/types.js';

describe('Shared Zod Schemas', () => {
  describe('signupSchema', () => {
    it('accepts a valid signup payload and normalizes fields', () => {
      const result = signupSchema.safeParse({
        name: '  Sudalaimani Kannan  ',
        organization: '  Acme Corp  ',
        email: '  User@Example.COM  ',
        password: 'SecurePassword123!',
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual({
          name: 'Sudalaimani Kannan',
          organization: 'Acme Corp',
          email: 'user@example.com',
          password: 'SecurePassword123!',
        });
      }
    });

    it('rejects name shorter than 2 characters after trimming', () => {
      const result = signupSchema.safeParse({
        name: ' A ',
        organization: 'Acme Corp',
        email: 'user@example.com',
        password: 'SecurePassword123!',
      });

      expect(result.success).toBe(false);
    });

    it('rejects empty organization', () => {
      const result = signupSchema.safeParse({
        name: 'Sudalaimani',
        organization: '   ',
        email: 'user@example.com',
        password: 'SecurePassword123!',
      });

      expect(result.success).toBe(false);
    });

    it('rejects invalid email address', () => {
      const result = signupSchema.safeParse({
        name: 'Sudalaimani',
        organization: 'Acme Corp',
        email: 'not-an-email',
        password: 'SecurePassword123!',
      });

      expect(result.success).toBe(false);
    });

    it('rejects password shorter than 8 characters', () => {
      const result = signupSchema.safeParse({
        name: 'Sudalaimani',
        organization: 'Acme Corp',
        email: 'user@example.com',
        password: 'short7',
      });

      expect(result.success).toBe(false);
    });
  });

  describe('signinSchema', () => {
    it('accepts valid credentials and normalizes email', () => {
      const result = signinSchema.safeParse({
        email: '  USER@Example.com ',
        password: 'password123',
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.email).toBe('user@example.com');
        expect(result.data.password).toBe('password123');
      }
    });

    it('rejects invalid email or empty password', () => {
      expect(signinSchema.safeParse({ email: 'bad', password: '123' }).success).toBe(false);
      expect(signinSchema.safeParse({ email: 'a@b.com', password: '' }).success).toBe(false);
    });
  });

  describe('paginationSchema', () => {
    it('applies default page=1 and limit=20 when omitted', () => {
      const result = paginationSchema.safeParse({});

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual({ page: 1, limit: 20 });
      }
    });

    it('coerces string query parameters into integers', () => {
      const result = paginationSchema.safeParse({ page: '3', limit: '50' });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual({ page: 3, limit: 50 });
      }
    });

    it('rejects invalid page numbers and limits exceeding 100', () => {
      expect(paginationSchema.safeParse({ page: '0' }).success).toBe(false);
      expect(paginationSchema.safeParse({ limit: '101' }).success).toBe(false);
      expect(paginationSchema.safeParse({ limit: '-5' }).success).toBe(false);
    });
  });

  describe('uuidParamSchema', () => {
    it('accepts a valid UUID', () => {
      const result = uuidParamSchema.safeParse({
        id: '1a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d',
      });

      expect(result.success).toBe(true);
    });

    it('rejects malformed UUID strings', () => {
      expect(uuidParamSchema.safeParse({ id: 'not-a-uuid' }).success).toBe(false);
      expect(uuidParamSchema.safeParse({ id: '' }).success).toBe(false);
    });
  });

  describe('documentUploadQuerySchema', () => {
    it('accepts empty query object and optional trimmed title', () => {
      expect(documentUploadQuerySchema.safeParse({}).success).toBe(true);

      const withTitle = documentUploadQuerySchema.safeParse({ title: '  Q3 Report  ' });
      expect(withTitle.success).toBe(true);
      if (withTitle.success) {
        expect(withTitle.data.title).toBe('Q3 Report');
      }
    });

    it('rejects blank title or title exceeding 255 characters', () => {
      expect(documentUploadQuerySchema.safeParse({ title: '   ' }).success).toBe(false);
      expect(documentUploadQuerySchema.safeParse({ title: 'a'.repeat(256) }).success).toBe(false);
    });
  });

  describe('Shared DTO Type Contracts', () => {
    it('constructs valid DTO and API envelope shapes', () => {
      const user: UserDTO = {
        id: '1a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d',
        name: 'Sudalaimani',
        organization: 'Acme Corp',
        email: 'user@example.com',
        createdAt: '2026-11-25T00:00:00.000Z',
      };

      const coords: CoordinatesDTO = { pageNumber: 1, sheetName: 'Summary', rowStart: 1, rowEnd: 10, slideNumber: 2 };
      const chunk: DocumentChunkDTO = {
        id: 'chunk-1',
        documentId: 'doc-1',
        chunkIndex: 0,
        content: 'Sample excerpt',
        coordinates: coords,
      };
      const doc: DocumentDTO = {
        id: 'doc-1',
        userId: user.id,
        title: 'Report',
        originalFilename: 'report.pdf',
        fileType: 'pdf',
        fileSize: 1024,
        status: 'completed',
        chunkCount: 1,
        storageUrl: 'https://res.cloudinary.com/example/raw/upload/report.pdf',
        createdAt: '2026-11-25T00:00:00.000Z',
      };
      const job: ProcessingJobDTO = {
        id: 'job-1',
        documentId: doc.id,
        status: 'completed',
        stage: 'COMPLETED',
        progress: 100,
        attemptCount: 1,
      };

      const ok: ApiResponse<{ user: UserDTO; doc: DocumentDTO; chunk: DocumentChunkDTO; job: ProcessingJobDTO }> = {
        success: true,
        data: { user, doc, chunk, job },
        timestamp: '2026-11-25T00:00:00.000Z',
      };
      const err: ApiErrorResponse = {
        success: false,
        error: { code: 'BAD_REQUEST', message: 'Invalid input' },
        timestamp: '2026-11-25T00:00:00.000Z',
      };

      expect(ok.success).toBe(true);
      expect(err.success).toBe(false);
    });
  });

  describe('documentFormatSchema', () => {
    it('accepts md, txt, and csv in documentFormatSchema and rejects image formats', () => {
      expect(documentFormatSchema.parse('md')).toBe('md');
      expect(documentFormatSchema.parse('txt')).toBe('txt');
      expect(documentFormatSchema.parse('csv')).toBe('csv');
      expect(() => documentFormatSchema.parse('png')).toThrow();
      expect(() => documentFormatSchema.parse('jpg')).toThrow();
    });
  });

  describe('searchQuerySchema', () => {
    it('trims q and applies default mode=hybrid and limit=10', () => {
      const result = searchQuerySchema.safeParse({ q: '  revenue growth  ' });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.q).toBe('revenue growth');
        expect(result.data.mode).toBe('hybrid');
        expect(result.data.limit).toBe(10);
      }
    });

    it('accepts valid format, date range, documentId, and coerced limit', () => {
      const result = searchQuerySchema.safeParse({
        q: 'operating income',
        mode: 'semantic',
        format: 'xlsx',
        startDate: '2026-01-01',
        endDate: '2026-11-25',
        documentId: '1a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d',
        limit: '25',
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.format).toBe('xlsx');
        expect(result.data.limit).toBe(25);
        expect(result.data.startDate).toBeInstanceOf(Date);
        expect(result.data.endDate).toBeInstanceOf(Date);
      }
    });

    it('accepts md, txt, and csv formats and rejects image formats', () => {
      for (const format of ['md', 'txt', 'csv'] as const) {
        const result = searchQuerySchema.safeParse({ q: 'notes', format });
        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.data.format).toBe(format);
        }
      }
      expect(searchQuerySchema.safeParse({ q: 'notes', format: 'png' }).success).toBe(false);
      expect(searchQuerySchema.safeParse({ q: 'notes', format: 'jpg' }).success).toBe(false);
    });

    it('rejects empty query, query over 300 chars, invalid limit, or startDate after endDate', () => {
      expect(searchQuerySchema.safeParse({ q: '   ' }).success).toBe(false);
      expect(searchQuerySchema.safeParse({ q: 'a'.repeat(301) }).success).toBe(false);
      expect(searchQuerySchema.safeParse({ q: 'valid', limit: '51' }).success).toBe(false);
      expect(
        searchQuerySchema.safeParse({
          q: 'valid',
          startDate: '2026-11-25',
          endDate: '2026-11-01',
        }).success
      ).toBe(false);
    });
  });

  describe('ragChatRequestSchema', () => {
    it('trims valid query and accepts optional sessionId and documentId UUIDs', () => {
      const parsed = ragChatRequestSchema.parse({
        query: '  What was Q3 operating income?  ',
        sessionId: '550e8400-e29b-41d4-a716-446655440000',
        documentId: '660e8400-e29b-41d4-a716-446655440001',
      });

      expect(parsed.query).toBe('What was Q3 operating income?');
      expect(parsed.sessionId).toBe('550e8400-e29b-41d4-a716-446655440000');
      expect(parsed.documentId).toBe('660e8400-e29b-41d4-a716-446655440001');
    });

    it('rejects empty/whitespace query, query > 2000 chars, and invalid UUIDs', () => {
      expect(() => ragChatRequestSchema.parse({ query: '' })).toThrow();
      expect(() => ragChatRequestSchema.parse({ query: '   ' })).toThrow();
      expect(() => ragChatRequestSchema.parse({ query: 'x'.repeat(2001) })).toThrow();
      expect(() =>
        ragChatRequestSchema.parse({ query: 'hi', sessionId: 'not-a-uuid' })
      ).toThrow();
      expect(() =>
        ragChatRequestSchema.parse({ query: 'hi', documentId: 'not-a-uuid' })
      ).toThrow();
    });
  });

  describe('chatSessionsQuerySchema', () => {
    it('defaults page=1 and limit=20', () => {
      expect(chatSessionsQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    });
  });

  describe('updateSettingsSchema', () => {
    it('accepts valid settings payload', () => {
      const parsed = updateSettingsSchema.parse({
        activeAiProvider: 'gemini',
        chunkSize: 800,
        chunkOverlap: 150,
      });
      expect(parsed).toEqual({
        activeAiProvider: 'gemini',
        chunkSize: 800,
        chunkOverlap: 150,
      });
    });

    it('rejects chunkOverlap >= chunkSize, > 50% overlap, negative overlap, or out-of-range chunkSize', () => {
      expect(
        updateSettingsSchema.safeParse({
          activeAiProvider: 'ollama',
          chunkSize: 600,
          chunkOverlap: 600,
        }).success
      ).toBe(false);
      expect(
        updateSettingsSchema.safeParse({
          activeAiProvider: 'ollama',
          chunkSize: 600,
          chunkOverlap: 350,
        }).success
      ).toBe(false);
      expect(
        updateSettingsSchema.safeParse({
          activeAiProvider: 'ollama',
          chunkSize: 600,
          chunkOverlap: -1,
        }).success
      ).toBe(false);
      expect(
        updateSettingsSchema.safeParse({
          activeAiProvider: 'ollama',
          chunkSize: 150,
          chunkOverlap: 50,
        }).success
      ).toBe(false);
    });
  });

  describe('testConnectionSchema', () => {
    it('accepts ollama, gemini, and cloudinary and rejects unknown providers', () => {
      expect(testConnectionSchema.parse({ provider: 'ollama' })).toEqual({ provider: 'ollama' });
      expect(testConnectionSchema.parse({ provider: 'gemini' })).toEqual({ provider: 'gemini' });
      expect(testConnectionSchema.parse({ provider: 'cloudinary' })).toEqual({
        provider: 'cloudinary',
      });
      expect(testConnectionSchema.safeParse({ provider: 'openai' }).success).toBe(false);
    });
  });

  describe('ragFeedbackRequestSchema', () => {
    it('accepts up, down, and null feedback values', () => {
      expect(ragFeedbackRequestSchema.parse({ feedback: 'up' })).toEqual({ feedback: 'up' });
      expect(ragFeedbackRequestSchema.parse({ feedback: 'down' })).toEqual({ feedback: 'down' });
      expect(ragFeedbackRequestSchema.parse({ feedback: null })).toEqual({ feedback: null });
    });

    it('rejects invalid feedback values', () => {
      expect(ragFeedbackRequestSchema.safeParse({ feedback: 'invalid' }).success).toBe(false);
    });
  });

  describe('createTagSchema & tagColorSchema', () => {
    it('accepts valid name and optional hex color defaulting to #6A6A6A', () => {
      const defaulted = createTagSchema.safeParse({ name: '  Q3 Financials  ' });
      expect(defaulted.success).toBe(true);
      if (defaulted.success) {
        expect(defaulted.data).toEqual({
          name: 'Q3 Financials',
          color: '#6A6A6A',
        });
      }

      const custom = createTagSchema.safeParse({ name: 'Board', color: '  #1a2B3c  ' });
      expect(custom.success).toBe(true);
      if (custom.success) {
        expect(custom.data).toEqual({
          name: 'Board',
          color: '#1a2B3c',
        });
      }

      expect(tagColorSchema.parse(undefined)).toBe('#6A6A6A');
    });

    it('rejects blank name, too-long name, or invalid hex color', () => {
      expect(createTagSchema.safeParse({ name: '   ' }).success).toBe(false);
      expect(createTagSchema.safeParse({ name: '' }).success).toBe(false);
      expect(createTagSchema.safeParse({ name: 'a'.repeat(51) }).success).toBe(false);
      expect(createTagSchema.safeParse({ name: 'Valid', color: '#123' }).success).toBe(false);
      expect(createTagSchema.safeParse({ name: 'Valid', color: '6A6A6A' }).success).toBe(false);
      expect(createTagSchema.safeParse({ name: 'Valid', color: '#GGGGGG' }).success).toBe(false);
      expect(createTagSchema.safeParse({ name: 'Valid', color: '#1234567' }).success).toBe(false);
    });
  });

  describe('updateDocumentSchema', () => {
    it('accepts title only, genre only, or both', () => {
      const titleOnly = updateDocumentSchema.safeParse({ title: '  Updated Title  ' });
      expect(titleOnly.success).toBe(true);
      if (titleOnly.success) {
        expect(titleOnly.data).toEqual({ title: 'Updated Title' });
      }

      const genreOnly = updateDocumentSchema.safeParse({ genre: 'Finance' });
      expect(genreOnly.success).toBe(true);
      if (genreOnly.success) {
        expect(genreOnly.data).toEqual({ genre: 'Finance' });
      }

      const both = updateDocumentSchema.safeParse({ title: 'Annual Report', genre: 'Legal' });
      expect(both.success).toBe(true);
      if (both.success) {
        expect(both.data).toEqual({ title: 'Annual Report', genre: 'Legal' });
      }
    });

    it('rejects empty object, blank/too-long title, or invalid genre', () => {
      expect(updateDocumentSchema.safeParse({}).success).toBe(false);
      expect(updateDocumentSchema.safeParse({ title: '   ' }).success).toBe(false);
      expect(updateDocumentSchema.safeParse({ title: 'a'.repeat(256) }).success).toBe(false);
      expect(updateDocumentSchema.safeParse({ genre: 'Fiction' }).success).toBe(false);
    });
  });

  describe('assignDocumentTagsSchema', () => {
    it('accepts an array of up to 20 UUIDs (including empty array to clear tags)', () => {
      const empty = assignDocumentTagsSchema.safeParse({ tagIds: [] });
      expect(empty.success).toBe(true);

      const ids = Array.from({ length: 20 }, (_, i) => {
        const suffix = String(i).padStart(12, '0');
        return `1a2b3c4d-5e6f-4a8b-9c0d-${suffix}`;
      });
      const maxAllowed = assignDocumentTagsSchema.safeParse({ tagIds: ids });
      expect(maxAllowed.success).toBe(true);
      if (maxAllowed.success) {
        expect(maxAllowed.data.tagIds).toHaveLength(20);
      }
    });

    it('rejects more than 20 UUIDs or malformed UUID entries', () => {
      const ids = Array.from({ length: 21 }, (_, i) => {
        const suffix = String(i).padStart(12, '0');
        return `1a2b3c4d-5e6f-4a8b-9c0d-${suffix}`;
      });
      expect(assignDocumentTagsSchema.safeParse({ tagIds: ids }).success).toBe(false);
      expect(assignDocumentTagsSchema.safeParse({ tagIds: ['not-a-uuid'] }).success).toBe(false);
    });
  });

  describe('searchQuerySchema genre & tagIds', () => {
    const uuid1 = '1a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d';
    const uuid2 = '2a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d';

    it('accepts optional genre and rejects invalid genre', () => {
      const ok = searchQuerySchema.safeParse({ q: 'revenue', genre: 'Finance' });
      expect(ok.success).toBe(true);
      if (ok.success) {
        expect(ok.data.genre).toBe('Finance');
      }

      expect(searchQuerySchema.safeParse({ q: 'revenue', genre: 'InvalidGenre' }).success).toBe(
        false
      );
    });

    it('normalizes tagIds from single UUID string, comma-separated UUIDs string, or UUID array', () => {
      const single = searchQuerySchema.safeParse({ q: 'revenue', tagIds: uuid1 });
      expect(single.success).toBe(true);
      if (single.success) {
        expect(single.data.tagIds).toEqual([uuid1]);
      }

      const csv = searchQuerySchema.safeParse({
        q: 'revenue',
        tagIds: ` ${uuid1} , ${uuid2} `,
      });
      expect(csv.success).toBe(true);
      if (csv.success) {
        expect(csv.data.tagIds).toEqual([uuid1, uuid2]);
      }

      const arr = searchQuerySchema.safeParse({ q: 'revenue', tagIds: [uuid1, uuid2] });
      expect(arr.success).toBe(true);
      if (arr.success) {
        expect(arr.data.tagIds).toEqual([uuid1, uuid2]);
      }

      const omitted = searchQuerySchema.safeParse({ q: 'revenue' });
      expect(omitted.success).toBe(true);
      if (omitted.success) {
        expect(omitted.data.tagIds).toBeUndefined();
      }
    });

    it('rejects invalid UUIDs in tagIds', () => {
      expect(searchQuerySchema.safeParse({ q: 'revenue', tagIds: 'not-a-uuid' }).success).toBe(
        false
      );
      expect(
        searchQuerySchema.safeParse({ q: 'revenue', tagIds: `${uuid1},bad-uuid` }).success
      ).toBe(false);
      expect(searchQuerySchema.safeParse({ q: 'revenue', tagIds: ['bad-uuid'] }).success).toBe(
        false
      );
    });
  });

  describe('TagDTO, DocumentDTO.tags, SearchResultItemDTO.genre type contracts', () => {
    it('supports TagDTO and optional fields on DocumentDTO and SearchResultItemDTO', () => {
      const tag: TagDTO = {
        id: '1a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d',
        name: 'Finance',
        color: '#6A6A6A',
        createdAt: '2026-12-20T00:00:00.000Z',
        documentCount: 3,
      };
      const doc: DocumentDTO = {
        id: 'doc-1',
        userId: 'user-1',
        title: 'Report',
        originalFilename: 'report.pdf',
        fileType: 'pdf',
        fileSize: 1024,
        genre: 'Finance',
        status: 'completed',
        chunkCount: 1,
        storageUrl: 'https://example.com/report.pdf',
        createdAt: '2026-12-20T00:00:00.000Z',
        tags: [tag],
      };
      const resultItem: SearchResultItemDTO = {
        chunkId: 'chunk-1',
        documentId: doc.id,
        documentTitle: doc.title,
        originalFilename: doc.originalFilename,
        fileType: 'pdf',
        genre: 'Finance',
        storageUrl: doc.storageUrl,
        chunkIndex: 0,
        content: 'Sample content',
        snippet: 'Sample content',
        coordinates: { pageNumber: 1 },
        score: 0.9,
        matchType: 'hybrid',
      };

      expect(doc.tags).toHaveLength(1);
      expect(resultItem.genre).toBe('Finance');
    });
  });

  describe('createBookmarkSchema', () => {
    const validChunkId = '1a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d';

    it('accepts valid chunkId with optional trimmed note up to 500 chars', () => {
      const withoutNote = createBookmarkSchema.safeParse({ chunkId: validChunkId });
      expect(withoutNote.success).toBe(true);
      if (withoutNote.success) {
        expect(withoutNote.data).toEqual({ chunkId: validChunkId });
      }

      const withNote = createBookmarkSchema.safeParse({
        chunkId: validChunkId,
        note: '  Important excerpt about Q3 margins  ',
      });
      expect(withNote.success).toBe(true);
      if (withNote.success) {
        expect(withNote.data).toEqual({
          chunkId: validChunkId,
          note: 'Important excerpt about Q3 margins',
        });
      }

      const maxNote = createBookmarkSchema.safeParse({
        chunkId: validChunkId,
        note: 'a'.repeat(500),
      });
      expect(maxNote.success).toBe(true);
    });

    it('rejects invalid UUID or note exceeding 500 characters', () => {
      expect(createBookmarkSchema.safeParse({ chunkId: 'not-a-uuid' }).success).toBe(false);
      expect(createBookmarkSchema.safeParse({ chunkId: '' }).success).toBe(false);
      expect(
        createBookmarkSchema.safeParse({ chunkId: validChunkId, note: 'a'.repeat(501) }).success
      ).toBe(false);
    });
  });

  describe('bookmarksQuerySchema', () => {
    it('defaults page=1 and limit=20 and coerces numeric query params', () => {
      expect(bookmarksQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
      expect(bookmarksQuerySchema.parse({ page: '2', limit: '30' })).toEqual({
        page: 2,
        limit: 30,
      });
      expect(bookmarksQuerySchema.safeParse({ page: '0' }).success).toBe(false);
      expect(bookmarksQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    });
  });

  describe('BookmarkDTO type contract', () => {
    it('constructs a valid BookmarkDTO shape', () => {
      const bookmark: BookmarkDTO = {
        id: '1a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d',
        userId: '2a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d',
        chunkId: '3a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d',
        documentId: '4a2b3c4d-5e6f-4a8b-9c0d-1e2f3a4b5c6d',
        documentTitle: 'Q3 Report',
        originalFilename: 'q3-report.pdf',
        fileType: 'pdf',
        coordinates: { pageNumber: 4 },
        content: 'Revenue increased 24% year over year.',
        note: 'Highlight for board deck',
        createdAt: '2026-12-20T00:00:00.000Z',
      };

      expect(bookmark.fileType).toBe('pdf');
      expect(bookmark.note).toBe('Highlight for board deck');
    });
  });

  describe('ocrLanguageSchema & OCR_LANGUAGE_OPTIONS', () => {
    const validLanguages: OcrLanguage[] = [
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
    ];

    it('accepts all 10 supported OCR languages', () => {
      for (const lang of validLanguages) {
        const result = ocrLanguageSchema.safeParse(lang);
        expect(result.success).toBe(true);
        if (result.success) {
          expect(result.data).toBe(lang);
        }
      }
    });

    it('rejects invalid or path-traversal OCR language codes', () => {
      expect(ocrLanguageSchema.safeParse('invalid').success).toBe(false);
      expect(ocrLanguageSchema.safeParse('../eng').success).toBe(false);
      expect(ocrLanguageSchema.safeParse('').success).toBe(false);
      expect(ocrLanguageSchema.safeParse('ENG').success).toBe(false);
    });

    it('exports OCR_LANGUAGE_OPTIONS for all 10 languages with labels', () => {
      expect(OCR_LANGUAGE_OPTIONS).toHaveLength(10);
      expect(OCR_LANGUAGE_OPTIONS.map((o) => o.code)).toEqual(validLanguages);
      for (const option of OCR_LANGUAGE_OPTIONS) {
        expect(option.label.trim().length).toBeGreaterThan(0);
      }
    });
  });

  describe('reprocessDocumentSchema', () => {
    it('accepts empty payload or valid ocrLanguage, maxPages (1..100), and forceOcr', () => {
      expect(reprocessDocumentSchema.safeParse({}).success).toBe(true);

      const full = reprocessDocumentSchema.safeParse({
        ocrLanguage: 'tam',
        maxPages: '25',
        forceOcr: true,
      });
      expect(full.success).toBe(true);
      if (full.success) {
        expect(full.data).toEqual({
          ocrLanguage: 'tam',
          maxPages: 25,
          forceOcr: true,
        });
      }

      expect(reprocessDocumentSchema.safeParse({ maxPages: 1 }).success).toBe(true);
      expect(reprocessDocumentSchema.safeParse({ maxPages: 100 }).success).toBe(true);
      expect(reprocessDocumentSchema.safeParse({ forceOcr: false }).success).toBe(true);
    });

    it('rejects maxPages 0, 101, non-integers, invalid ocrLanguage, or non-boolean forceOcr', () => {
      expect(reprocessDocumentSchema.safeParse({ maxPages: 0 }).success).toBe(false);
      expect(reprocessDocumentSchema.safeParse({ maxPages: 101 }).success).toBe(false);
      expect(reprocessDocumentSchema.safeParse({ maxPages: -1 }).success).toBe(false);
      expect(reprocessDocumentSchema.safeParse({ maxPages: 2.5 }).success).toBe(false);
      expect(reprocessDocumentSchema.safeParse({ ocrLanguage: 'invalid' }).success).toBe(false);
      expect(reprocessDocumentSchema.safeParse({ ocrLanguage: '../eng' }).success).toBe(false);
      expect(reprocessDocumentSchema.safeParse({ forceOcr: 'yes' }).success).toBe(false);
    });
  });

  describe('updateSettingsSchema ocrLanguage & DTO extensions', () => {
    it('accepts optional valid ocrLanguage and rejects invalid ocrLanguage', () => {
      const withLang = updateSettingsSchema.safeParse({
        activeAiProvider: 'gemini',
        chunkSize: 800,
        chunkOverlap: 150,
        ocrLanguage: 'jpn',
      });
      expect(withLang.success).toBe(true);
      if (withLang.success) {
        expect(withLang.data.ocrLanguage).toBe('jpn');
      }

      expect(
        updateSettingsSchema.safeParse({
          activeAiProvider: 'gemini',
          chunkSize: 800,
          chunkOverlap: 150,
          ocrLanguage: '../eng',
        }).success
      ).toBe(false);
    });

    it('supports optional ocrLanguage on WorkspaceSettingsDTO and metadata on DocumentDTO', () => {
      const settings: WorkspaceSettingsDTO = {
        userId: 'user-1',
        activeAiProvider: 'ollama',
        chunkSize: 1000,
        chunkOverlap: 200,
        ocrLanguage: 'fra',
        updatedAt: '2026-12-20T00:00:00.000Z',
      };
      const doc: DocumentDTO = {
        id: 'doc-1',
        userId: 'user-1',
        title: 'Scanned PDF',
        originalFilename: 'scanned.pdf',
        fileType: 'pdf',
        fileSize: 2048,
        status: 'completed',
        chunkCount: 3,
        storageUrl: 'https://example.com/scanned.pdf',
        createdAt: '2026-12-20T00:00:00.000Z',
        metadata: { ocrLanguage: 'fra', pageCount: 3 },
      };

      expect(settings.ocrLanguage).toBe('fra');
      expect(doc.metadata).toEqual({ ocrLanguage: 'fra', pageCount: 3 });
    });
  });
});
