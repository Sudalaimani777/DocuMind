import type { CoordinatesDTO } from '@documind/shared';

/**
 * Formats structural document coordinates into human-readable citation labels.
 */
export function formatCoordinates(coords: CoordinatesDTO, chunkIndex = 0): string {
  const parts: string[] = [];

  if (coords.pageNumber !== undefined) {
    parts.push(coords.isOcr ? `Page ${coords.pageNumber} (OCR)` : `Page ${coords.pageNumber}`);
  }
  if (coords.sheetName) {
    if (coords.rowStart !== undefined && coords.rowEnd !== undefined) {
      parts.push(`Sheet: ${coords.sheetName} · Rows ${coords.rowStart}–${coords.rowEnd}`);
    } else {
      parts.push(`Sheet: ${coords.sheetName}`);
    }
  } else if (coords.rowStart !== undefined && coords.rowEnd !== undefined) {
    parts.push(
      coords.rowStart === coords.rowEnd
        ? `Row ${coords.rowStart}`
        : `Rows ${coords.rowStart}–${coords.rowEnd}`
    );
  }
  if (coords.slideNumber !== undefined) {
    parts.push(`Slide ${coords.slideNumber}`);
  }
  if (coords.section) {
    parts.push(`Section ${coords.section}`);
  }
  if (coords.lineStart !== undefined) {
    if (coords.lineEnd !== undefined && coords.lineEnd !== coords.lineStart) {
      parts.push(`Lines ${coords.lineStart}–${coords.lineEnd}`);
    } else {
      parts.push(`Line ${coords.lineStart}`);
    }
  }

  if (parts.length === 0) {
    parts.push(`Chunk #${chunkIndex + 1}`);
  }

  return parts.join(' · ');
}
