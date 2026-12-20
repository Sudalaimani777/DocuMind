import { describe, it, expect } from 'vitest';
import * as xlsx from 'xlsx';
import type { CoordinatesDTO } from '@documind/shared';
import { OllamaAdapter } from '../src/features/ai/ollama.adapter.js';
import { GeminiAdapter, type GeminiEmbeddingClient } from '../src/features/ai/gemini.adapter.js';
import { SseService, type ProcessingProgressEvent } from '../src/features/processing/sse.service.js';
import {
  DocumentIngestionProcessor,
  type IIngestionRepository,
  type NewChunkRecord,
} from '../src/features/processing/worker.js';
import type { AIProvider } from '../src/features/ai/ai.provider.js';

function make768Vector(seed = 0.01): number[] {
  return Array.from({ length: 768 }, (_, i) => Number(((i + 1) * seed).toFixed(6)));
}

class InMemoryIngestionRepository implements IIngestionRepository {
  public readonly jobUpdates: Array<{ jobId: string; status: string; stage: string; progress: number; errorLog?: string }> = [];
  public readonly docUpdates: Array<{ documentId: string; status: string; chunkCount?: number; metadata?: Record<string, unknown> }> = [];
  public readonly chunksByDoc = new Map<string, NewChunkRecord[]>();

  async updateJobState(
    jobId: string,
    update: {
      status: string;
      stage: string;
      progress: number;
      errorLog?: string | null;
      startedAt?: Date;
      completedAt?: Date;
    }
  ): Promise<void> {
    this.jobUpdates.push({
      jobId,
      status: update.status,
      stage: update.stage,
      progress: update.progress,
      ...(update.errorLog ? { errorLog: update.errorLog } : {}),
    });
  }

  async updateDocumentState(
    documentId: string,
    update: {
      status: string;
      chunkCount?: number;
      metadata?: Record<string, unknown>;
    }
  ): Promise<void> {
    this.docUpdates.push({
      documentId,
      ...update,
    });
  }

  async replaceDocumentChunks(
    documentId: string,
    chunks: NewChunkRecord[],
    metadata: Record<string, unknown>
  ): Promise<void> {
    this.chunksByDoc.set(documentId, chunks);
    this.docUpdates.push({
      documentId,
      status: 'completed',
      chunkCount: chunks.length,
      metadata,
    });
  }
}

describe('Milestone 1.7: Pluggable AI Adapters & BullMQ Worker Orchestrator', () => {
  describe('OllamaAdapter', () => {
    it('calls batched /api/embed with nomic-embed-text and validates 768 dimensions', async () => {
      const calls: Array<{ url: string; body: unknown }> = [];
      const fakeFetch: typeof fetch = async (input, init) => {
        calls.push({
          url: String(input),
          body: JSON.parse(String(init?.body ?? '{}')),
        });
        return new Response(
          JSON.stringify({ embeddings: [make768Vector(0.001), make768Vector(0.002)] }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      };

      const adapter = new OllamaAdapter('http://localhost:11434', fakeFetch);
      const vectors = await adapter.generateBatchEmbeddings(['Chunk one', 'Chunk two']);

      expect(calls).toHaveLength(1);
      expect(calls[0].url).toBe('http://localhost:11434/api/embed');
      expect(calls[0].body).toEqual({
        model: 'nomic-embed-text',
        input: ['Chunk one', 'Chunk two'],
      });
      expect(vectors).toHaveLength(2);
      expect(vectors[0]).toHaveLength(768);
    });

    it('falls back to legacy /api/embeddings when /api/embed returns 404', async () => {
      const urls: string[] = [];
      const fakeFetch: typeof fetch = async (input) => {
        const url = String(input);
        urls.push(url);
        if (url.endsWith('/api/embed')) {
          return new Response('Not Found', { status: 404 });
        }
        return new Response(JSON.stringify({ embedding: make768Vector(0.003) }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      };

      const adapter = new OllamaAdapter('http://localhost:11434', fakeFetch);
      const vectors = await adapter.generateBatchEmbeddings(['Legacy chunk']);

      expect(urls).toEqual([
        'http://localhost:11434/api/embed',
        'http://localhost:11434/api/embeddings',
      ]);
      expect(vectors).toHaveLength(1);
      expect(vectors[0]).toHaveLength(768);
    });

    it('throws when Ollama returns wrong embedding dimensions or non-OK status', async () => {
      const badDimFetch: typeof fetch = async () =>
        new Response(JSON.stringify({ embedding: [0.1, 0.2] }), { status: 200 });

      const adapter = new OllamaAdapter('http://localhost:11434', badDimFetch);
      await expect(adapter.generateEmbedding('test')).rejects.toThrow(/768/);

      const failFetch: typeof fetch = async () =>
        new Response('Service Unavailable', { status: 503 });
      const failingAdapter = new OllamaAdapter('http://localhost:11434', failFetch);
      await expect(failingAdapter.generateEmbedding('test')).rejects.toThrow(/503/);
    });

    it('runs multiple 32-chunk batches concurrently (<= 2) and preserves exact vector order', async () => {
      let active = 0;
      let maxActive = 0;
      let callIndex = 0;
      const batchSizes: number[] = [];

      const fakeFetch: typeof fetch = async (_input, init) => {
        active++;
        maxActive = Math.max(maxActive, active);
        const currentCall = callIndex++;
        const body = JSON.parse(String(init?.body ?? '{}')) as { input: string[] };
        batchSizes.push(body.input.length);

        try {
          // Delay the first batch longer so later batches resolve first
          await new Promise((resolve) => setTimeout(resolve, currentCall === 0 ? 30 : 5));
          const embeddings = body.input.map((text) => {
            const idx = Number(text.split('-')[1]);
            return make768Vector((idx + 1) * 0.0001);
          });
          return new Response(JSON.stringify({ embeddings }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        } finally {
          active--;
        }
      };

      const adapter = new OllamaAdapter('http://localhost:11434', fakeFetch);
      const texts = Array.from({ length: 100 }, (_, i) => `chunk-${i}`);
      const vectors = await adapter.generateBatchEmbeddings(texts);

      expect(batchSizes).toEqual([32, 32, 32, 4]);
      expect(maxActive).toBeGreaterThan(1);
      expect(maxActive).toBeLessThanOrEqual(2);
      expect(vectors).toHaveLength(100);
      for (let i = 0; i < texts.length; i++) {
        expect(vectors[i]).toEqual(make768Vector((i + 1) * 0.0001));
      }
    });
  });

  describe('GeminiAdapter', () => {
    it('embeds text using gemini-embedding-001 with 768 outputDimensionality and batching', async () => {
      const requests: Array<{ model: string; contents: string | string[]; config?: unknown }> = [];
      const fakeClient: GeminiEmbeddingClient = {
        models: {
          async embedContent(params) {
            requests.push(params);
            const count = Array.isArray(params.contents) ? params.contents.length : 1;
            return {
              embeddings: Array.from({ length: count }, () => ({ values: make768Vector(0.002) })),
            };
          },
        },
      };

      const adapter = new GeminiAdapter('test-api-key', fakeClient);
      const single = await adapter.generateBatchEmbeddings(['Hello Gemini']);
      const batched = await adapter.generateBatchEmbeddings(['Chunk A', 'Chunk B']);

      expect(requests).toHaveLength(2);
      expect(requests[0].model).toBe('gemini-embedding-001');
      expect(requests[0].contents).toBe('Hello Gemini');
      expect(requests[1].contents).toEqual(['Chunk A', 'Chunk B']);
      expect(single[0]).toHaveLength(768);
      expect(batched).toHaveLength(2);
    });

    it('throws when GEMINI_API_KEY is missing', async () => {
      const adapter = new GeminiAdapter('');
      await expect(adapter.generateEmbedding('hello')).rejects.toThrow(/GEMINI_API_KEY/);
    });

    it('runs multiple 100-chunk batches concurrently (<= 4) and preserves exact vector order', async () => {
      let active = 0;
      let maxActive = 0;
      let callIndex = 0;
      const batchSizes: number[] = [];

      const fakeClient: GeminiEmbeddingClient = {
        models: {
          async embedContent(params) {
            active++;
            maxActive = Math.max(maxActive, active);
            const currentCall = callIndex++;
            const items = Array.isArray(params.contents) ? params.contents : [params.contents];
            batchSizes.push(items.length);

            try {
              // Delay the first batch longer so later batches resolve first
              await new Promise((resolve) => setTimeout(resolve, currentCall === 0 ? 30 : 5));
              return {
                embeddings: items.map((text) => {
                  const idx = Number(text.split('-')[1]);
                  return { values: make768Vector((idx + 1) * 0.0001) };
                }),
              };
            } finally {
              active--;
            }
          },
        },
      };

      const adapter = new GeminiAdapter('test-api-key', fakeClient);
      const texts = Array.from({ length: 450 }, (_, i) => `gemini-${i}`);
      const vectors = await adapter.generateBatchEmbeddings(texts);

      expect(batchSizes).toEqual([100, 100, 100, 100, 50]);
      expect(maxActive).toBeGreaterThan(1);
      expect(maxActive).toBeLessThanOrEqual(4);
      expect(vectors).toHaveLength(450);
      for (let i = 0; i < texts.length; i++) {
        expect(vectors[i]).toEqual(make768Vector((i + 1) * 0.0001));
      }
    });
  });

  describe('DocumentIngestionProcessor (Worker Pipeline)', () => {
    function buildSampleXlsx(): Buffer {
      const wb = xlsx.utils.book_new();
      const sheet = xlsx.utils.aoa_to_sheet([
        ['Department', 'Q3 Revenue', 'Notes'],
        ['Cloud', '12.4M', 'Strong enterprise expansion'],
        ['AI Search', '8.2M', 'pgvector adoption'],
      ]);
      xlsx.utils.book_append_sheet(wb, sheet, 'Financials');
      return xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    }

    it('runs download -> extract -> chunk -> embed -> insert and emits SSE lifecycle events', async () => {
      const repo = new InMemoryIngestionRepository();
      const sse = new SseService();
      const events: ProcessingProgressEvent[] = [];
      sse.subscribe('user-1', (e) => events.push(e));

      const xlsxBuf = buildSampleXlsx();
      const fakeAi: AIProvider = {
        providerName: 'gemini',
        dimensions: 768,
        async generateEmbedding() {
          return make768Vector();
        },
        async generateBatchEmbeddings(texts) {
          return texts.map(() => make768Vector());
        },
      };

      const processor = new DocumentIngestionProcessor({
        repository: repo,
        aiProvider: fakeAi,
        sseService: sse,
        downloadBuffer: async () => xlsxBuf,
        classifyGenre: async () => 'Finance',
      });

      await processor.processJob({
        jobId: 'job-1',
        documentId: 'doc-1',
        userId: 'user-1',
        fileType: 'xlsx',
        storageUrl: 'https://res.cloudinary.com/demo/raw/upload/doc.xlsx',
      });

      const storedChunks = repo.chunksByDoc.get('doc-1');
      expect(storedChunks).toBeDefined();
      expect(storedChunks!.length).toBeGreaterThanOrEqual(1);
      expect(storedChunks![0].embedding).toHaveLength(768);
      expect((storedChunks![0].coordinates as CoordinatesDTO).sheetName).toBe('Financials');
      expect(events.map((e) => e.stage)).toEqual([
        'EXTRACTING',
        'EXTRACTING',
        'EXTRACTING',
        'CHUNKING',
        'EMBEDDING',
        'COMPLETED',
      ]);
      expect(events.filter((e) => e.stage === 'EXTRACTING').map((e) => e.progress)).toEqual([
        15,
        25,
        35,
      ]);
    });

    it('handles scanned PDFs cleanly with chunkCount=0 and no empty embeddings', async () => {
      const repo = new InMemoryIngestionRepository();
      const sse = new SseService();
      let embedCalls = 0;

      const scannedPdf = Buffer.from(
        '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n' +
          '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n' +
          '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj\n' +
          'xref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n' +
          'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF\n',
        'utf8'
      );

      const fakeAi: AIProvider = {
        providerName: 'ollama',
        dimensions: 768,
        async generateEmbedding() {
          embedCalls++;
          return make768Vector();
        },
        async generateBatchEmbeddings(texts) {
          embedCalls += texts.length;
          return texts.map(() => make768Vector());
        },
      };

      const processor = new DocumentIngestionProcessor({
        repository: repo,
        aiProvider: fakeAi,
        sseService: sse,
        downloadBuffer: async () => scannedPdf,
      });

      await processor.processJob({
        jobId: 'job-scan',
        documentId: 'doc-scan',
        userId: 'user-1',
        fileType: 'pdf',
        storageUrl: 'https://res.cloudinary.com/demo/raw/upload/scan.pdf',
      });

      expect(embedCalls).toBe(0);
      expect(repo.chunksByDoc.get('doc-scan')).toBeUndefined();
      const finalDoc = repo.docUpdates[repo.docUpdates.length - 1];
      expect(finalDoc.status).toBe('completed');
      expect(finalDoc.chunkCount).toBe(0);
      expect(finalDoc.metadata?.isScanned).toBe(true);
    }, 15_000);

    it('marks job and document failed and emits SSE FAILED when download or AI fails', async () => {
      const repo = new InMemoryIngestionRepository();
      const sse = new SseService();
      const events: ProcessingProgressEvent[] = [];
      sse.subscribe('user-1', (e) => events.push(e));

      const fakeAi: AIProvider = {
        providerName: 'gemini',
        dimensions: 768,
        async generateEmbedding() {
          throw new Error('Upstream timeout');
        },
        async generateBatchEmbeddings() {
          throw new Error('Upstream timeout');
        },
      };

      const processor = new DocumentIngestionProcessor({
        repository: repo,
        aiProvider: fakeAi,
        sseService: sse,
        downloadBuffer: async () => buildSampleXlsx(),
      });

      await expect(
        processor.processJob({
          jobId: 'job-err',
          documentId: 'doc-err',
          userId: 'user-1',
          fileType: 'xlsx',
          storageUrl: 'https://res.cloudinary.com/demo/raw/upload/err.xlsx',
        })
      ).rejects.toThrow(/Upstream timeout/);

      const lastJob = repo.jobUpdates[repo.jobUpdates.length - 1];
      expect(lastJob.status).toBe('failed');
      expect(lastJob.stage).toBe('FAILED');
      expect(lastJob.errorLog).toContain('Upstream timeout');
      expect(events[events.length - 1].stage).toBe('FAILED');
    });

    it('extends BullMQ lock and emits intermediate progress across multi-batch embeddings', async () => {
      const wb = xlsx.utils.book_new();
      for (let i = 1; i <= 140; i++) {
        const sheet = xlsx.utils.aoa_to_sheet([
          ['Metric', 'Value'],
          [`KPI ${i}`, `${i * 100}`],
        ]);
        xlsx.utils.book_append_sheet(wb, sheet, `Sheet${i}`);
      }
      const largeXlsx = xlsx.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

      const repo = new InMemoryIngestionRepository();
      const sse = new SseService();
      const events: ProcessingProgressEvent[] = [];
      sse.subscribe('user-1', (e) => events.push(e));

      const batchSizes: number[] = [];
      let lockExtensions = 0;

      const fakeAi: AIProvider = {
        providerName: 'ollama',
        dimensions: 768,
        async generateEmbedding() {
          return make768Vector();
        },
        async generateBatchEmbeddings(texts) {
          batchSizes.push(texts.length);
          return texts.map(() => make768Vector());
        },
      };

      const processor = new DocumentIngestionProcessor({
        repository: repo,
        aiProvider: fakeAi,
        sseService: sse,
        downloadBuffer: async () => largeXlsx,
        classifyGenre: async () => 'Operations',
      });

      await processor.processJob(
        {
          jobId: 'job-batch',
          documentId: 'doc-batch',
          userId: 'user-1',
          fileType: 'xlsx',
          storageUrl: 'https://res.cloudinary.com/demo/raw/upload/large.xlsx',
        },
        async () => {
          lockExtensions++;
        }
      );

      expect(batchSizes).toEqual([128, 12]);
      expect(lockExtensions).toBe(3);
      const embeddingEvents = events.filter((e) => e.stage === 'EMBEDDING');
      expect(embeddingEvents.map((e) => e.progress)).toEqual([70, 93]);
      expect(events[events.length - 1].stage).toBe('COMPLETED');
    });

    it('runs OCR on a non-scanned PDF when forceOcr is true and forwards ocrLanguage and maxPages', async () => {
      const textContent =
        'This is a digital PDF document containing more than fifty characters of selectable text content.';
      const streamData = `BT /F1 12 Tf 72 720 Td (${textContent}) Tj ET`;
      const objects = [
        '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
        '2 0 obj\n<< /Type /Pages /Kids [4 0 R] /Count 1 >>\nendobj\n',
        '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
        '4 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents 5 0 R >>\nendobj\n',
        `5 0 obj\n<< /Length ${Buffer.byteLength(streamData, 'utf8')} >>\nstream\n${streamData}\nendstream\nendobj\n`,
      ];
      let pdf = '%PDF-1.4\n';
      const offsets: number[] = [0];
      for (const obj of objects) {
        offsets.push(Buffer.byteLength(pdf, 'utf8'));
        pdf += obj;
      }
      const xrefOffset = Buffer.byteLength(pdf, 'utf8');
      pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
      for (let i = 1; i < offsets.length; i++) {
        pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
      }
      pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
      const digitalPdf = Buffer.from(pdf, 'utf8');

      const repo = new InMemoryIngestionRepository();
      const sse = new SseService();
      const ocrCalls: Array<{ language?: string; maxPages?: number }> = [];

      const fakeAi: AIProvider = {
        providerName: 'ollama',
        dimensions: 768,
        async generateEmbedding() {
          return make768Vector();
        },
        async generateBatchEmbeddings(texts) {
          return texts.map(() => make768Vector());
        },
      };

      const processor = new DocumentIngestionProcessor({
        repository: repo,
        aiProvider: fakeAi,
        sseService: sse,
        downloadBuffer: async () => digitalPdf,
        classifyGenre: async () => 'General',
        ocrExtractor: async (_buf, opts) => {
          ocrCalls.push({ language: opts?.language, maxPages: opts?.maxPages });
          await opts?.onPageProgress?.(1, 1);
          return {
            segments: [
              { content: 'Forced OCR recognized text', coordinates: { pageNumber: 1, isOcr: true } },
            ],
            isScanned: true,
            pageCount: 1,
            metadata: {
              isScanned: true,
              isOcr: true,
              pageCount: 1,
              ocrLanguage: opts?.language ?? 'eng',
            },
          };
        },
      });

      await processor.processJob({
        jobId: 'job-force-ocr',
        documentId: 'doc-force-ocr',
        userId: 'user-1',
        fileType: 'pdf',
        storageUrl: 'https://res.cloudinary.com/demo/raw/upload/digital.pdf',
        forceOcr: true,
        ocrLanguage: 'hin',
        maxPages: 12,
      });

      expect(ocrCalls).toEqual([{ language: 'hin', maxPages: 12 }]);
      const chunks = repo.chunksByDoc.get('doc-force-ocr');
      expect(chunks).toBeDefined();
      expect(chunks![0].content).toBe('Forced OCR recognized text');
      expect((chunks![0].coordinates as CoordinatesDTO).isOcr).toBe(true);
      const finalDoc = repo.docUpdates[repo.docUpdates.length - 1];
      expect(finalDoc.metadata?.ocrLanguage).toBe('hin');
    });
  });
});
