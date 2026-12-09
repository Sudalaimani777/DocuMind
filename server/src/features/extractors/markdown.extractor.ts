import type { ExtractedSegment, ExtractionResult } from './extractor.types.js';

const LINES_PER_SEGMENT = 40;
const ATX_HEADING_REGEX = /^(#{1,6})\s+(.+?)\s*#*$/;
const FENCE_REGEX = /^\s*(```|~~~)/;

function normalizeText(buffer: Buffer): string {
  return buffer.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

function splitIntoLineWindows(lines: string[]): ExtractedSegment[] {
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
  return segments;
}

/**
 * Extracts Markdown content by ATX headings while ignoring fenced code blocks,
 * falling back to 40-line windows when no headings are present.
 */
export async function extractMarkdown(buffer: Buffer): Promise<ExtractionResult> {
  const text = normalizeText(buffer);
  const lines = text.split('\n');

  interface HeadingBoundary {
    section?: string;
    startIdx: number;
  }

  const boundaries: HeadingBoundary[] = [];
  let inFence = false;
  let fenceMarker: string | null = null;
  let headingCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fenceMatch = line.match(FENCE_REGEX);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!inFence) {
        inFence = true;
        fenceMarker = marker;
      } else if (fenceMarker === marker) {
        inFence = false;
        fenceMarker = null;
      }
      continue;
    }

    if (!inFence) {
      const headingMatch = line.match(ATX_HEADING_REGEX);
      if (headingMatch) {
        headingCount++;
        boundaries.push({
          section: headingMatch[2].trim(),
          startIdx: i,
        });
      }
    }
  }

  if (boundaries.length === 0) {
    return {
      segments: splitIntoLineWindows(lines),
      isScanned: false,
      metadata: {
        lineCount: lines.length,
        headingCount: 0,
      },
    };
  }

  const segments: ExtractedSegment[] = [];

  if (boundaries[0].startIdx > 0) {
    const preamble = lines.slice(0, boundaries[0].startIdx).join('\n');
    if (preamble.trim().length > 0) {
      segments.push({
        content: preamble,
        coordinates: {
          lineStart: 1,
          lineEnd: boundaries[0].startIdx,
        },
      });
    }
  }

  for (let i = 0; i < boundaries.length; i++) {
    const current = boundaries[i];
    const nextStart = i + 1 < boundaries.length ? boundaries[i + 1].startIdx : lines.length;
    const sectionLines = lines.slice(current.startIdx, nextStart);
    const content = sectionLines.join('\n');
    if (content.trim().length === 0) continue;

    segments.push({
      content,
      coordinates: {
        section: current.section,
        lineStart: current.startIdx + 1,
        lineEnd: nextStart,
      },
    });
  }

  return {
    segments,
    isScanned: false,
    metadata: {
      lineCount: lines.length,
      headingCount,
    },
  };
}
