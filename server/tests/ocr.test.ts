import { describe, it, expect, vi } from 'vitest';
import { extractScannedPdf, MAX_OCR_PAGES } from '../src/features/extractors/ocr.extractor.js';

describe('Scanned PDF OCR Extractor', () => {
  it('tags extracted OCR segments with { pageNumber, isOcr: true } and skips blank pages', async () => {
    const progressCalls: Array<[number, number]> = [];
    const result = await extractScannedPdf(Buffer.from('%PDF-1.4 mock'), {
      onPageProgress: (page, total) => {
        progressCalls.push([page, total]);
      },
      rasterizeAndRecognize: async (_buf, opts) => {
        await opts.onPageProgress?.(1, 3);
        await opts.onPageProgress?.(2, 3);
        await opts.onPageProgress?.(3, 3);
        return {
          totalDocPages: 3,
          pageTexts: [
            { pageNumber: 1, text: 'Scanned Invoice #101' },
            { pageNumber: 3, text: 'Total Due: $4,200' },
          ],
        };
      },
    });

    expect(result.isScanned).toBe(true);
    expect(result.pageCount).toBe(3);
    expect(result.segments).toEqual([
      { content: 'Scanned Invoice #101', coordinates: { pageNumber: 1, isOcr: true } },
      { content: 'Total Due: $4,200', coordinates: { pageNumber: 3, isOcr: true } },
    ]);
    expect(result.metadata).toMatchObject({
      isScanned: true,
      isOcr: true,
      pageCount: 3,
      ocrPagesProcessed: 3,
      ocrTruncated: false,
      totalCharacters: 'Scanned Invoice #101'.length + 'Total Due: $4,200'.length,
    });
    expect(progressCalls).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
  });

  it('sets ocrTruncated = true when totalDocPages exceeds MAX_OCR_PAGES', async () => {
    const spy = vi.fn(async (_buf: Buffer, opts: { maxPages: number }) => ({
      totalDocPages: 40,
      pageTexts: [{ pageNumber: 1, text: 'Page 1 content' }],
    }));

    const result = await extractScannedPdf(Buffer.from('%PDF-1.4 large'), {
      rasterizeAndRecognize: spy,
    });

    expect(spy).toHaveBeenCalledWith(expect.any(Buffer), expect.objectContaining({ maxPages: MAX_OCR_PAGES }));
    expect(result.metadata).toMatchObject({
      pageCount: 40,
      ocrPagesProcessed: MAX_OCR_PAGES,
      ocrTruncated: true,
    });
  });

  it('respects custom maxPages override and marks ocrTruncated = false when within cap', async () => {
    const result = await extractScannedPdf(Buffer.from('%PDF-1.4 small'), {
      maxPages: 10,
      rasterizeAndRecognize: async () => ({
        totalDocPages: 5,
        pageTexts: [],
      }),
    });

    expect(result.segments).toEqual([]);
    expect(result.metadata).toMatchObject({
      pageCount: 5,
      ocrPagesProcessed: 5,
      ocrTruncated: false,
      totalCharacters: 0,
    });
  });

  it('defaults language to eng, forwards custom language, and records ocrLanguage in metadata', async () => {
    const defaultSpy = vi.fn(async (_buf: Buffer, opts: { maxPages: number; language: string }) => ({
      totalDocPages: 1,
      pageTexts: [{ pageNumber: 1, text: 'Hello world' }],
    }));

    const defaultResult = await extractScannedPdf(Buffer.from('%PDF-1.4 default'), {
      rasterizeAndRecognize: defaultSpy,
    });

    expect(defaultSpy).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.objectContaining({ language: 'eng', maxPages: MAX_OCR_PAGES })
    );
    expect(defaultResult.metadata).toMatchObject({ ocrLanguage: 'eng' });

    const tamilSpy = vi.fn(async (_buf: Buffer, opts: { maxPages: number; language: string }) => ({
      totalDocPages: 1,
      pageTexts: [{ pageNumber: 1, text: 'Vanakkam' }],
    }));

    const tamilResult = await extractScannedPdf(Buffer.from('%PDF-1.4 tamil'), {
      language: 'tam',
      rasterizeAndRecognize: tamilSpy,
    });

    expect(tamilSpy).toHaveBeenCalledWith(
      expect.any(Buffer),
      expect.objectContaining({ language: 'tam', maxPages: MAX_OCR_PAGES })
    );
    expect(tamilResult.metadata).toMatchObject({ ocrLanguage: 'tam' });
  });

  it('clamps maxPages to the 1..100 range', async () => {
    const lowSpy = vi.fn(async (_buf: Buffer, opts: { maxPages: number }) => ({
      totalDocPages: 5,
      pageTexts: [],
    }));
    await extractScannedPdf(Buffer.from('%PDF-1.4 low'), {
      maxPages: 0,
      rasterizeAndRecognize: lowSpy,
    });
    expect(lowSpy).toHaveBeenCalledWith(expect.any(Buffer), expect.objectContaining({ maxPages: 1 }));

    const highSpy = vi.fn(async (_buf: Buffer, opts: { maxPages: number }) => ({
      totalDocPages: 150,
      pageTexts: [],
    }));
    const highResult = await extractScannedPdf(Buffer.from('%PDF-1.4 high'), {
      maxPages: 250,
      rasterizeAndRecognize: highSpy,
    });
    expect(highSpy).toHaveBeenCalledWith(expect.any(Buffer), expect.objectContaining({ maxPages: 100 }));
    expect(highResult.metadata).toMatchObject({
      pageCount: 150,
      ocrPagesProcessed: 100,
      ocrTruncated: true,
    });
  });
});
