import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocumentChunkDTO, DocumentDTO } from '@documind/shared';
import { StructuredCoordinateViewer } from '../src/features/documents/components/StructuredCoordinateViewer';

const makeDocument = (overrides?: Partial<DocumentDTO>): DocumentDTO => ({
  id: 'doc-1',
  userId: 'user-1',
  title: 'Sample Document',
  originalFilename: 'sample.xlsx',
  fileType: 'xlsx',
  fileSize: 4096,
  status: 'completed',
  chunkCount: 2,
  storageUrl: 'https://res.cloudinary.com/demo/raw/upload/sample.xlsx',
  createdAt: '2026-12-09T00:00:00.000Z',
  ...overrides,
});

describe('StructuredCoordinateViewer', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('groups xlsx chunks by sheetName with tabs, auto-selects target sheet, and renders Markdown tables', () => {
    const doc = makeDocument({ fileType: 'xlsx', originalFilename: 'financials.xlsx' });
    const chunks: DocumentChunkDTO[] = [
      {
        id: 'chunk-s1',
        documentId: 'doc-1',
        chunkIndex: 0,
        content: '| Region | Revenue |\n| --- | --- |\n| North | 100 |',
        coordinates: { sheetName: 'Summary', rowStart: 1, rowEnd: 2 },
      },
      {
        id: 'chunk-s2',
        documentId: 'doc-1',
        chunkIndex: 1,
        content: '| Quarter | Margin |\n| --- | --- |\n| Q4 | 42% |',
        coordinates: { sheetName: 'Details', rowStart: 10, rowEnd: 12 },
      },
    ];

    render(
      <StructuredCoordinateViewer
        document={doc}
        chunks={chunks}
        targetChunkId="chunk-s2"
        targetCoordinates={{ sheetName: 'Details', rowStart: 10, rowEnd: 12 }}
      />
    );

    const summaryTab = screen.getByRole('tab', { name: 'Summary' });
    const detailsTab = screen.getByRole('tab', { name: 'Details' });
    expect(detailsTab).toHaveAttribute('aria-selected', 'true');
    expect(summaryTab).toHaveAttribute('aria-selected', 'false');

    expect(screen.getByText('Q4')).toBeInTheDocument();
    expect(screen.getByText('42%')).toBeInTheDocument();
    expect(screen.queryByText('North')).not.toBeInTheDocument();

    const highlighted = screen.getByTestId('chunk-card-chunk-s2');
    expect(highlighted).toHaveAttribute('data-highlighted', 'true');
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();

    fireEvent.click(summaryTab);
    expect(summaryTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('North')).toBeInTheDocument();
  });

  it('renders pptx slide cards ordered by slideNumber', () => {
    const doc = makeDocument({ fileType: 'pptx', originalFilename: 'deck.pptx' });
    const chunks: DocumentChunkDTO[] = [
      {
        id: 'slide-3',
        documentId: 'doc-1',
        chunkIndex: 1,
        content: 'Third slide outlook',
        coordinates: { slideNumber: 3 },
      },
      {
        id: 'slide-1',
        documentId: 'doc-1',
        chunkIndex: 0,
        content: 'Title slide intro',
        coordinates: { slideNumber: 1 },
      },
    ];

    render(<StructuredCoordinateViewer document={doc} chunks={chunks} />);

    const cards = screen.getAllByTestId(/^chunk-card-/);
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveAttribute('data-testid', 'chunk-card-slide-1');
    expect(cards[1]).toHaveAttribute('data-testid', 'chunk-card-slide-3');
    expect(screen.getByText('Slide 1')).toBeInTheDocument();
    expect(screen.getByText('Slide 3')).toBeInTheDocument();
  });

  it('renders md sections grouped by section with line range badges', () => {
    const doc = makeDocument({ fileType: 'md', originalFilename: 'README.md' });
    const chunks: DocumentChunkDTO[] = [
      {
        id: 'md-1',
        documentId: 'doc-1',
        chunkIndex: 0,
        content: 'Architecture overview body',
        coordinates: { section: 'Architecture', lineStart: 1, lineEnd: 12 },
      },
      {
        id: 'md-2',
        documentId: 'doc-1',
        chunkIndex: 1,
        content: 'Deployment steps body',
        coordinates: { section: 'Deployment', lineStart: 13, lineEnd: 24 },
      },
    ];

    render(
      <StructuredCoordinateViewer
        document={doc}
        chunks={chunks}
        targetCoordinates={{ section: 'Deployment', lineStart: 13, lineEnd: 24 }}
      />
    );

    expect(screen.getByText('Architecture')).toBeInTheDocument();
    expect(screen.getByText('Deployment')).toBeInTheDocument();
    expect(screen.getByText(/Lines 1–12/)).toBeInTheDocument();
    expect(screen.getByText(/Lines 13–24/)).toBeInTheDocument();
    expect(screen.getByTestId('chunk-card-md-2')).toHaveAttribute('data-highlighted', 'true');
  });

  it('renders txt line-range blocks and csv tables with row badges', () => {
    const txtDoc = makeDocument({ fileType: 'txt', originalFilename: 'notes.txt' });
    const txtChunks: DocumentChunkDTO[] = [
      {
        id: 'txt-1',
        documentId: 'doc-1',
        chunkIndex: 0,
        content: 'First log entry\nSecond log entry',
        coordinates: { lineStart: 1, lineEnd: 2 },
      },
    ];

    const { rerender } = render(<StructuredCoordinateViewer document={txtDoc} chunks={txtChunks} />);
    expect(screen.getByText('Lines 1–2')).toBeInTheDocument();
    expect(screen.getByText(/First log entry/)).toBeInTheDocument();

    const csvDoc = makeDocument({ fileType: 'csv', originalFilename: 'metrics.csv' });
    const csvChunks: DocumentChunkDTO[] = [
      {
        id: 'csv-1',
        documentId: 'doc-1',
        chunkIndex: 0,
        content: '| Metric | Value |\n| --- | --- |\n| Latency | 12ms |',
        coordinates: { rowStart: 1, rowEnd: 2 },
      },
    ];

    rerender(<StructuredCoordinateViewer document={csvDoc} chunks={csvChunks} />);
    expect(screen.getByText('Rows 1–2')).toBeInTheDocument();
    expect(screen.getByText('Latency')).toBeInTheDocument();
    expect(screen.getByText('12ms')).toBeInTheDocument();
  });

  it('strips <script> and onerror XSS payloads via DOMPurify', () => {
    const doc = makeDocument({ fileType: 'csv', originalFilename: 'xss.csv' });
    const chunks: DocumentChunkDTO[] = [
      {
        id: 'xss-1',
        documentId: 'doc-1',
        chunkIndex: 0,
        content:
          '| Name | Payload |\n| --- | --- |\n| Safe | <script>alert(1)</script><img src="x" onerror="alert(2)" />Hello |',
        coordinates: { rowStart: 1, rowEnd: 2 },
      },
    ];

    const { container } = render(<StructuredCoordinateViewer document={doc} chunks={chunks} />);

    expect(container.querySelector('script')).toBeNull();
    const img = container.querySelector('img');
    if (img) {
      expect(img.getAttribute('onerror')).toBeNull();
    }
    expect(screen.getByText(/Hello/)).toBeInTheDocument();
  });
});
