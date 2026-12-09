import * as xlsx from 'xlsx';
import type { ExtractedSegment, ExtractionResult } from './extractor.types.js';
import { formatCell, rowsToMarkdownTable } from './table.helper.js';

const ROWS_PER_SEGMENT = 20;

/**
 * Extracts CSV rows into 20-row Markdown table segments, repeating the header row on each slice.
 */
export async function extractCsv(buffer: Buffer): Promise<ExtractionResult> {
  const workbook = xlsx.read(buffer, { type: 'buffer', raw: false });
  const firstSheetName = workbook.SheetNames[0];
  const sheet = firstSheetName ? workbook.Sheets[firstSheetName] : undefined;

  if (!sheet) {
    return {
      segments: [],
      isScanned: false,
      metadata: { rowCount: 0 },
    };
  }

  const rawRows = xlsx.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
  });

  const nonEmptyRows = rawRows
    .map((row, idx) => ({ row, rowNumber: idx + 1 }))
    .filter(({ row }) => row.some((cell) => formatCell(cell).length > 0));

  if (nonEmptyRows.length === 0) {
    return {
      segments: [],
      isScanned: false,
      metadata: { rowCount: 0 },
    };
  }

  const headerRow = nonEmptyRows[0];
  const dataRows = nonEmptyRows.slice(1);
  const segments: ExtractedSegment[] = [];

  if (dataRows.length === 0) {
    const mdTable = rowsToMarkdownTable([headerRow.row]);
    if (mdTable) {
      segments.push({
        content: mdTable,
        coordinates: {
          rowStart: headerRow.rowNumber,
          rowEnd: headerRow.rowNumber,
        },
      });
    }
  } else {
    for (let i = 0; i < dataRows.length; i += ROWS_PER_SEGMENT) {
      const slice = dataRows.slice(i, i + ROWS_PER_SEGMENT);
      const mdTable = rowsToMarkdownTable([headerRow.row, ...slice.map((entry) => entry.row)]);
      if (!mdTable) continue;

      segments.push({
        content: mdTable,
        coordinates: {
          rowStart: slice[0].rowNumber,
          rowEnd: slice[slice.length - 1].rowNumber,
        },
      });
    }
  }

  return {
    segments,
    isScanned: false,
    metadata: {
      rowCount: nonEmptyRows.length,
    },
  };
}
