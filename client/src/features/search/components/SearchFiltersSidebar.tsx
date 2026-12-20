import { X } from 'lucide-react';
import type { DocumentFormat, DocumentGenre } from '@documind/shared';
import { DOCUMENT_GENRES } from '../../documents/components/DocumentMetadataDrawer';
import { useTagsQuery } from '../../documents/hooks/useDocuments';

export type DatePreset = 'all' | '7d' | '30d' | '90d';

const FORMAT_CHECKBOXES: Array<{ value: DocumentFormat; label: string }> = [
  { value: 'pdf', label: 'PDF (.pdf)' },
  { value: 'docx', label: 'Word (.docx)' },
  { value: 'xlsx', label: 'Excel (.xlsx)' },
  { value: 'pptx', label: 'PowerPoint (.pptx)' },
  { value: 'md', label: 'Markdown (.md)' },
  { value: 'txt', label: 'Plain Text (.txt)' },
  { value: 'csv', label: 'CSV (.csv)' },
];

interface SearchFiltersSidebarProps {
  selectedFormats: DocumentFormat[];
  selectedGenre: DocumentGenre | undefined;
  selectedTagIds: string[];
  datePreset: DatePreset;
  minConfidence: number;
  documentId: string | undefined;
  onToggleFormat: (format: DocumentFormat) => void;
  onGenreChange: (genre: DocumentGenre | undefined) => void;
  onToggleTagId: (tagId: string) => void;
  onDatePresetChange: (preset: DatePreset) => void;
  onMinConfidenceChange: (value: number) => void;
  onClearDocumentScope: () => void;
  onResetAll: () => void;
}

/**
 * Left faceted filter rail for file format, topic (genre), tags, ingestion date, match confidence, and document scope.
 */
export function SearchFiltersSidebar({
  selectedFormats,
  selectedGenre,
  selectedTagIds,
  datePreset,
  minConfidence,
  documentId,
  onToggleFormat,
  onGenreChange,
  onToggleTagId,
  onDatePresetChange,
  onMinConfidenceChange,
  onClearDocumentScope,
  onResetAll,
}: SearchFiltersSidebarProps) {
  const tagsQuery = useTagsQuery();
  const availableTags = tagsQuery.data ?? [];

  return (
    <aside
      aria-label="Search Filters"
      className="bg-surface border border-outline rounded-md p-4 flex flex-col gap-4"
    >
      <div className="flex items-center justify-between border-b border-outline pb-2.5">
        <h2 className="font-t04 text-t04 font-semibold text-on-surface">Filters</h2>
        <button
          type="button"
          onClick={onResetAll}
          className="font-t05 text-t05 text-secondary hover:underline"
        >
          Reset all
        </button>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="font-t05 text-t05 text-on-surface-variant mb-1">File Format</legend>
        {FORMAT_CHECKBOXES.map((opt) => (
          <label
            key={opt.value}
            className="flex items-center gap-2 font-t04 text-t04 text-on-surface cursor-pointer"
          >
            <input
              type="checkbox"
              checked={selectedFormats.includes(opt.value)}
              onChange={() => onToggleFormat(opt.value)}
              className="w-4 h-4 rounded-xs border-outline accent-secondary text-secondary focus:ring-outline-focus cursor-pointer"
            />
            <span>{opt.label}</span>
          </label>
        ))}
      </fieldset>

      <div className="flex flex-col gap-2 pt-3 border-t border-outline">
        <label htmlFor="topic-genre-filter" className="font-t05 text-t05 text-on-surface-variant">
          Topic (Genre)
        </label>
        <select
          id="topic-genre-filter"
          value={selectedGenre ?? 'all'}
          onChange={(e) =>
            onGenreChange(e.target.value === 'all' ? undefined : (e.target.value as DocumentGenre))
          }
          className="w-full px-3 py-2 rounded-md bg-surface border border-outline text-on-surface font-t04 text-t04 focus:outline-none focus:border-outline-focus focus:ring-1 focus:ring-outline-focus"
        >
          <option value="all">All Topics</option>
          {DOCUMENT_GENRES.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
      </div>

      <fieldset className="flex flex-col gap-2 pt-3 border-t border-outline">
        <legend className="font-t05 text-t05 text-on-surface-variant mb-1">Tags</legend>
        {availableTags.length === 0 ? (
          <span className="font-t05 text-t05 text-on-surface-variant">
            No custom tags yet
          </span>
        ) : (
          availableTags.map((tag) => (
            <label
              key={tag.id}
              className="flex items-center gap-2 font-t04 text-t04 text-on-surface cursor-pointer"
            >
              <input
                type="checkbox"
                checked={selectedTagIds.includes(tag.id)}
                onChange={() => onToggleTagId(tag.id)}
                className="w-4 h-4 rounded-xs border-outline accent-secondary text-secondary focus:ring-outline-focus cursor-pointer"
              />
              <span
                className="w-2 h-2 rounded-full shrink-0 border border-black/10"
                style={{ backgroundColor: tag.color }}
                aria-hidden="true"
              />
              <span className="truncate">{tag.name}</span>
            </label>
          ))
        )}
      </fieldset>

      <div className="flex flex-col gap-2 pt-3 border-t border-outline">
        <label htmlFor="date-filter" className="font-t05 text-t05 text-on-surface-variant">
          Date Ingested
        </label>
        <select
          id="date-filter"
          value={datePreset}
          onChange={(e) => onDatePresetChange(e.target.value as DatePreset)}
          className="w-full px-3 py-2 rounded-md bg-surface border border-outline text-on-surface font-t04 text-t04 focus:outline-none focus:border-outline-focus focus:ring-1 focus:ring-outline-focus"
        >
          <option value="all">Any time</option>
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
        </select>
      </div>

      <div className="flex flex-col gap-2 pt-3 border-t border-outline">
        <label htmlFor="confidence-filter" className="font-t05 text-t05 text-on-surface-variant">
          Match Confidence
        </label>
        <select
          id="confidence-filter"
          value={String(minConfidence)}
          onChange={(e) => onMinConfidenceChange(Number(e.target.value))}
          className="w-full px-3 py-2 rounded-md bg-surface border border-outline text-on-surface font-t04 text-t04 focus:outline-none focus:border-outline-focus focus:ring-1 focus:ring-outline-focus"
        >
          <option value="0">All matches</option>
          <option value="90">90%+ High confidence</option>
          <option value="80">80%+ Strong match</option>
        </select>
      </div>

      {documentId ? (
        <div className="pt-3 border-t border-outline flex flex-col gap-2">
          <span className="font-t05 text-t05 text-on-surface-variant">Document Scope</span>
          <div className="inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-surface-accent-subtle border border-outline text-on-surface font-t05 text-t05">
            <span className="truncate">ID: {documentId.slice(0, 8)}...</span>
            <button
              type="button"
              onClick={onClearDocumentScope}
              aria-label="Clear document scope"
              className="text-secondary hover:text-on-surface"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
