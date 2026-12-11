/**
 * Escapes pipe characters and normalizes newlines for Markdown table cells.
 */
export function formatCell(cell: unknown): string {
  if (cell === null || cell === undefined) return '';
  return String(cell).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

/**
 * Formats a 2D array of cell values into a GitHub-Flavored Markdown table.
 */
export function rowsToMarkdownTable(rows: unknown[][]): string {
  if (rows.length === 0) return '';
  const colCount = Math.max(...rows.map((r) => r.length));
  if (colCount === 0) return '';

  const formatRow = (row: unknown[]) =>
    `| ${Array.from({ length: colCount }, (_, i) => formatCell(row[i])).join(' | ')} |`;

  const lines = [formatRow(rows[0]), `| ${Array(colCount).fill('---').join(' | ')} |`];
  for (let i = 1; i < rows.length; i++) {
    lines.push(formatRow(rows[i]));
  }
  return lines.join('\n');
}
