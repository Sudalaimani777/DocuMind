import { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import type { CoordinatesDTO, DocumentChunkDTO, DocumentDTO } from '@documind/shared';
import { formatCoordinates } from '../utils/formatters';

export interface StructuredCoordinateViewerProps {
  document: DocumentDTO;
  chunks: DocumentChunkDTO[];
  targetChunkId?: string | null;
  targetCoordinates?: CoordinatesDTO | null;
}

function findTargetChunkId(
  chunks: DocumentChunkDTO[],
  targetChunkId?: string | null,
  targetCoordinates?: CoordinatesDTO | null
): string | null {
  if (targetChunkId && chunks.some((c) => c.id === targetChunkId)) {
    return targetChunkId;
  }

  if (!targetCoordinates) {
    return null;
  }

  const matched = chunks.find((chunk) => {
    const coords = chunk.coordinates;
    if (
      targetCoordinates.pageNumber !== undefined &&
      coords.pageNumber === targetCoordinates.pageNumber
    ) {
      return true;
    }
    if (
      targetCoordinates.slideNumber !== undefined &&
      coords.slideNumber === targetCoordinates.slideNumber
    ) {
      return true;
    }
    if (targetCoordinates.sheetName !== undefined) {
      if (coords.sheetName !== targetCoordinates.sheetName) {
        return false;
      }
      if (targetCoordinates.rowStart !== undefined) {
        return coords.rowStart === targetCoordinates.rowStart;
      }
      return true;
    }
    if (
      targetCoordinates.section !== undefined &&
      coords.section === targetCoordinates.section
    ) {
      if (targetCoordinates.lineStart !== undefined) {
        return coords.lineStart === targetCoordinates.lineStart;
      }
      return true;
    }
    if (
      targetCoordinates.lineStart !== undefined &&
      coords.lineStart === targetCoordinates.lineStart
    ) {
      return true;
    }
    return false;
  });

  return matched?.id ?? null;
}

function isSeparatorRow(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|')) return false;
  const cells = trimmed
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
  return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell));
}

function splitPipeRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function containsMarkdownTable(content: string): boolean {
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length - 1; i += 1) {
    if (lines[i].trim().startsWith('|') && isSeparatorRow(lines[i + 1])) {
      return true;
    }
  }
  return false;
}

/**
 * Converts Markdown pipe-tables and surrounding lines into sanitized HTML.
 */
function renderSanitizedMarkdownHtml(content: string): string {
  const lines = content.split(/\r?\n/);
  const parts: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const current = lines[i];
    const next = lines[i + 1];

    if (current.trim().startsWith('|') && next !== undefined && isSeparatorRow(next)) {
      const headers = splitPipeRow(current);
      const bodyRows: string[][] = [];
      i += 2;

      while (i < lines.length && lines[i].trim().startsWith('|')) {
        bodyRows.push(splitPipeRow(lines[i]));
        i += 1;
      }

      const ths = headers
        .map(
          (h) =>
            `<th class="border-b border-outline bg-surface-subtle/60 px-3 py-2 text-left font-t05 text-t05 text-on-surface">${h}</th>`
        )
        .join('');

      const trs = bodyRows
        .map((row) => {
          const tds = headers
            .map(
              (_, colIdx) =>
                `<td class="border-b border-outline px-3 py-2 font-t04 text-t04 text-on-surface align-top">${row[colIdx] ?? ''}</td>`
            )
            .join('');
          return `<tr>${tds}</tr>`;
        })
        .join('');

      parts.push(
        `<div class="overflow-x-auto rounded-md border border-outline bg-surface"><table class="w-full border-collapse"><thead><tr>${ths}</tr></thead><tbody>${trs}</tbody></table></div>`
      );
      continue;
    }

    if (current.trim().length > 0) {
      parts.push(`<p class="font-t04 text-t04 text-on-surface whitespace-pre-wrap">${current}</p>`);
    }
    i += 1;
  }

  return DOMPurify.sanitize(parts.join(''));
}

interface ChunkCardProps {
  chunk: DocumentChunkDTO;
  fileType: string;
  isHighlighted: boolean;
  cardRef: (el: HTMLElement | null) => void;
  badgeLabel?: string;
}

function ChunkCard({ chunk, fileType, isHighlighted, cardRef, badgeLabel }: ChunkCardProps) {
  const label = badgeLabel ?? formatCoordinates(chunk.coordinates, chunk.chunkIndex);
  const useTableHtml =
    fileType === 'xlsx' || fileType === 'csv' || containsMarkdownTable(chunk.content);
  const sanitizedHtml = useMemo(
    () => (useTableHtml ? renderSanitizedMarkdownHtml(chunk.content) : null),
    [useTableHtml, chunk.content]
  );

  return (
    <article
      ref={cardRef}
      data-testid={`chunk-card-${chunk.id}`}
      data-highlighted={isHighlighted ? 'true' : 'false'}
      className={`rounded-md border p-20 transition-colors duration-instant ease-instant ${
        isHighlighted
          ? 'bg-surface-accent-subtle border-primary'
          : 'bg-surface border-outline'
      }`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <span
          className={`inline-flex items-center rounded-pill border px-2.5 py-0.5 font-t05 text-t05 ${
            isHighlighted
              ? 'border-primary bg-surface text-secondary'
              : 'border-outline bg-surface-subtle/60 text-on-surface-variant'
          }`}
        >
          {label}
        </span>
        {isHighlighted ? (
          <span className="font-t05 text-t05 text-primary">Cited excerpt</span>
        ) : null}
      </div>

      {sanitizedHtml !== null ? (
        <div
          className="space-y-3"
          dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
        />
      ) : fileType === 'txt' ? (
        <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-mono-md text-on-surface">
          {chunk.content}
        </pre>
      ) : (
        <p className="whitespace-pre-wrap font-t04 text-t04 text-on-surface">
          {chunk.content}
        </p>
      )}
    </article>
  );
}

/**
 * Renders structured coordinate-grouped document previews for non-PDF formats
 * and PDF Extracted Text fallback mode, with DOMPurify sanitization and auto-scroll.
 */
export function StructuredCoordinateViewer({
  document,
  chunks,
  targetChunkId = null,
  targetCoordinates = null,
}: StructuredCoordinateViewerProps) {
  const fileType = document.fileType.toLowerCase();
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());

  const matchedChunkId = useMemo(
    () => findTargetChunkId(chunks, targetChunkId, targetCoordinates),
    [chunks, targetChunkId, targetCoordinates]
  );

  const sheetGroups = useMemo(() => {
    if (fileType !== 'xlsx') return [];
    const map = new Map<string, DocumentChunkDTO[]>();
    for (const chunk of chunks) {
      const sheet = chunk.coordinates.sheetName || 'Sheet 1';
      const existing = map.get(sheet);
      if (existing) {
        existing.push(chunk);
      } else {
        map.set(sheet, [chunk]);
      }
    }
    return Array.from(map.entries()).map(([sheetName, sheetChunks]) => ({
      sheetName,
      chunks: sheetChunks,
    }));
  }, [fileType, chunks]);

  const initialSheet = useMemo(() => {
    if (fileType !== 'xlsx' || sheetGroups.length === 0) return '';
    if (
      targetCoordinates?.sheetName &&
      sheetGroups.some((g) => g.sheetName === targetCoordinates.sheetName)
    ) {
      return targetCoordinates.sheetName;
    }
    if (matchedChunkId) {
      const matched = chunks.find((c) => c.id === matchedChunkId);
      if (matched?.coordinates.sheetName) {
        return matched.coordinates.sheetName;
      }
    }
    return sheetGroups[0].sheetName;
  }, [fileType, sheetGroups, targetCoordinates?.sheetName, matchedChunkId, chunks]);

  const [activeSheet, setActiveSheet] = useState<string>(initialSheet);

  useEffect(() => {
    if (initialSheet) {
      setActiveSheet(initialSheet);
    }
  }, [initialSheet]);

  useEffect(() => {
    if (!matchedChunkId) return;
    const el = cardRefs.current.get(matchedChunkId);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [matchedChunkId, activeSheet]);

  const setCardRef = (id: string) => (el: HTMLElement | null) => {
    if (el) {
      cardRefs.current.set(id, el);
    } else {
      cardRefs.current.delete(id);
    }
  };

  if (chunks.length === 0) {
    return (
      <div className="rounded-md border border-outline bg-surface p-32 text-center font-t04 text-t04 text-on-surface-variant">
        No extracted text chunks available for this document.
      </div>
    );
  }

  if (fileType === 'xlsx') {
    const activeGroup =
      sheetGroups.find((g) => g.sheetName === activeSheet) ?? sheetGroups[0];

    return (
      <div className="flex flex-col gap-15">
        <div
          role="tablist"
          aria-label="Spreadsheet sheets"
          className="flex flex-wrap items-center gap-2 border-b border-outline pb-3"
        >
          {sheetGroups.map(({ sheetName }) => {
            const isSelected = sheetName === activeGroup.sheetName;
            return (
              <button
                key={sheetName}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveSheet(sheetName)}
                className={`rounded-pill border px-3 py-1 font-t05 text-t05 transition-colors duration-instant ease-instant ${
                  isSelected
                    ? 'border-primary bg-surface-accent-subtle text-secondary'
                    : 'border-outline bg-surface text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {sheetName}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-15">
          {activeGroup.chunks.map((chunk) => (
            <ChunkCard
              key={chunk.id}
              chunk={chunk}
              fileType={fileType}
              isHighlighted={chunk.id === matchedChunkId}
              cardRef={setCardRef(chunk.id)}
            />
          ))}
        </div>
      </div>
    );
  }

  if (fileType === 'pptx') {
    const orderedSlides = [...chunks].sort(
      (a, b) =>
        (a.coordinates.slideNumber ?? a.chunkIndex) -
        (b.coordinates.slideNumber ?? b.chunkIndex)
    );

    return (
      <div className="flex flex-col gap-15">
        {orderedSlides.map((chunk) => (
          <ChunkCard
            key={chunk.id}
            chunk={chunk}
            fileType={fileType}
            isHighlighted={chunk.id === matchedChunkId}
            cardRef={setCardRef(chunk.id)}
          />
        ))}
      </div>
    );
  }

  if (fileType === 'md') {
    const sections = new Map<string, DocumentChunkDTO[]>();
    for (const chunk of chunks) {
      const sectionName = chunk.coordinates.section || 'Document';
      const existing = sections.get(sectionName);
      if (existing) {
        existing.push(chunk);
      } else {
        sections.set(sectionName, [chunk]);
      }
    }

    return (
      <div className="flex flex-col gap-20">
        {Array.from(sections.entries()).map(([sectionName, sectionChunks]) => (
          <section key={sectionName} className="flex flex-col gap-3">
            <h3 className="border-b border-outline pb-1 font-t03 text-t03 text-on-surface">
              {sectionName}
            </h3>
            <div className="flex flex-col gap-15">
              {sectionChunks.map((chunk) => (
                <ChunkCard
                  key={chunk.id}
                  chunk={chunk}
                  fileType={fileType}
                  isHighlighted={chunk.id === matchedChunkId}
                  cardRef={setCardRef(chunk.id)}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    );
  }

  const orderedChunks = [...chunks].sort((a, b) => a.chunkIndex - b.chunkIndex);

  return (
    <div className="flex flex-col gap-15">
      {orderedChunks.map((chunk) => (
        <ChunkCard
          key={chunk.id}
          chunk={chunk}
          fileType={fileType}
          isHighlighted={chunk.id === matchedChunkId}
          cardRef={setCardRef(chunk.id)}
        />
      ))}
    </div>
  );
}
