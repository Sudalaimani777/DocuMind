import type { ExtractedSegment, ExtractionResult } from './extractor.types.js';

const LINES_PER_SEGMENT = 40;

/**
 * Extracts plain text in 40-line segments with 1-based lineStart and lineEnd coordinates.
 */
export async function extractText(buffer: Buffer): Promise<ExtractionResult> {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const lines = text.split('\n');
  const segments: ExtractedSegment[] = [];

  for (let i = 0; i < lines.length; i += LINES_PER_SEGMENT) {
    const slice = lines.slice(i, i + LINES_PER_SEGMENT);
    const content = slice.join('\n');
    if (content.trim().length === 0) continue;

    segments.push({
      content,
      coordinates: {
        lineStart: i + 1,
        lineEnd: i + slice.length,
      },
    });
  }

  return {
    segments,
    isScanned: false,
    metadata: {
      lineCount: lines.length,
    },
  };
}
