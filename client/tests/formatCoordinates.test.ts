import { describe, it, expect } from 'vitest';
import { formatCoordinates } from '../src/core/lib/formatCoordinates';
import { formatCoordinates as searchFormatCoordinates } from '../src/features/search/utils/formatCoordinates';

describe('formatCoordinates', () => {
  it('re-exports formatCoordinates from search utils', () => {
    expect(searchFormatCoordinates).toBe(formatCoordinates);
  });

  it('formats Markdown section and line range', () => {
    expect(formatCoordinates({ section: 'API', lineStart: 5, lineEnd: 20 })).toBe(
      'Section API · Lines 5–20'
    );
  });

  it('formats single-line Markdown or text coordinates', () => {
    expect(formatCoordinates({ section: 'Intro', lineStart: 3, lineEnd: 3 })).toBe(
      'Section Intro · Line 3'
    );
  });

  it('formats Plain Text line range without section', () => {
    expect(formatCoordinates({ lineStart: 1, lineEnd: 40 })).toBe('Lines 1–40');
  });

  it('formats CSV row range without sheetName', () => {
    expect(formatCoordinates({ rowStart: 2, rowEnd: 21 })).toBe('Rows 2–21');
  });

  it('preserves existing PDF, Excel, PowerPoint, and fallback formatting', () => {
    expect(formatCoordinates({ pageNumber: 14 })).toBe('Page 14');
    expect(formatCoordinates({ pageNumber: 4, isOcr: true })).toBe('Page 4 (OCR)');
    expect(formatCoordinates({ sheetName: 'Q1', rowStart: 2, rowEnd: 10 })).toBe(
      'Sheet: Q1 · Rows 2–10'
    );
    expect(formatCoordinates({ slideNumber: 3 })).toBe('Slide 3');
    expect(formatCoordinates({}, 2)).toBe('Chunk #3');
  });
});
