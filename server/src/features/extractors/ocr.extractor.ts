import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createCanvas } from '@napi-rs/canvas';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createWorker } from 'tesseract.js';
import type { OcrLanguage } from '@documind/shared';
import type { ExtractedSegment, ExtractionResult } from './extractor.types.js';

const require = createRequire(import.meta.url);
GlobalWorkerOptions.workerSrc = pathToFileURL(
  require.resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')
).href;

export const MAX_OCR_PAGES = 25;
const DEFAULT_OCR_SCALE = 1.75;
const MAX_CANVAS_DIMENSION = 3508;

export interface OcrExtractionOptions {
  maxPages?: number;
  language?: OcrLanguage;
  onPageProgress?: (page: number, totalPages: number) => void | Promise<void>;
  rasterizeAndRecognize?: (
    buffer: Buffer,
    options: {
      maxPages: number;
      language: OcrLanguage;
      onPageProgress?: (page: number, totalPages: number) => void | Promise<void>;
    }
  ) => Promise<{ pageTexts: Array<{ pageNumber: number; text: string }>; totalDocPages: number }>;
}

async function defaultRasterizeAndRecognize(
  buffer: Buffer,
  options: {
    maxPages: number;
    language: OcrLanguage;
    onPageProgress?: (page: number, totalPages: number) => void | Promise<void>;
  }
): Promise<{ pageTexts: Array<{ pageNumber: number; text: string }>; totalDocPages: number }> {
  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    disableFontFace: true,
  });
  const pdfDoc = await loadingTask.promise;
  const totalDocPages = pdfDoc.numPages;
  const pagesToProcess = Math.min(totalDocPages, options.maxPages);
  const pageTexts: Array<{ pageNumber: number; text: string }> = [];

  const tesseractWorker = await createWorker(options.language);

  try {
    for (let pageNumber = 1; pageNumber <= pagesToProcess; pageNumber += 1) {
      const page = await pdfDoc.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const clampedScale = Math.min(
        DEFAULT_OCR_SCALE,
        MAX_CANVAS_DIMENSION / Math.max(baseViewport.width, 1),
        MAX_CANVAS_DIMENSION / Math.max(baseViewport.height, 1)
      );
      const viewport = page.getViewport({ scale: Math.max(0.5, clampedScale) });
      const width = Math.max(1, Math.floor(viewport.width));
      const height = Math.max(1, Math.floor(viewport.height));

      const canvas = createCanvas(width, height);
      const context = canvas.getContext('2d');

      await page.render({
        canvas: canvas as never,
        canvasContext: context as never,
        viewport,
      }).promise;

      const pngBuffer = canvas.toBuffer('image/png');
      const result = await tesseractWorker.recognize(pngBuffer);
      const text = result.data.text.trim();

      if (text.length > 0) {
        pageTexts.push({ pageNumber, text });
      }

      page.cleanup();
      if (options.onPageProgress) {
        await options.onPageProgress(pageNumber, pagesToProcess);
      }
    }
  } finally {
    await tesseractWorker.terminate();
    await loadingTask.destroy();
  }

  return { pageTexts, totalDocPages };
}

/**
 * Extracts text page-by-page from a scanned image-only PDF using sequential
 * canvas rasterization and a single reused Tesseract OCR worker.
 */
export async function extractScannedPdf(
  buffer: Buffer,
  options: OcrExtractionOptions = {}
): Promise<ExtractionResult> {
  const maxPages = Math.min(100, Math.max(1, options.maxPages ?? MAX_OCR_PAGES));
  const language: OcrLanguage = options.language ?? 'eng';
  const runner = options.rasterizeAndRecognize ?? defaultRasterizeAndRecognize;

  const { pageTexts, totalDocPages } = await runner(buffer, {
    maxPages,
    language,
    onPageProgress: options.onPageProgress,
  });

  const pagesToProcess = Math.min(totalDocPages, maxPages);
  const ocrTruncated = totalDocPages > maxPages;
  const segments: ExtractedSegment[] = pageTexts.map(({ pageNumber, text }) => ({
    content: text,
    coordinates: { pageNumber, isOcr: true },
  }));
  const totalCharacters = segments.reduce((sum, seg) => sum + seg.content.length, 0);

  return {
    segments,
    isScanned: true,
    pageCount: totalDocPages,
    metadata: {
      isScanned: true,
      isOcr: true,
      ocrLanguage: language,
      pageCount: totalDocPages,
      ocrPagesProcessed: pagesToProcess,
      ocrTruncated,
      totalCharacters,
    },
  };
}
