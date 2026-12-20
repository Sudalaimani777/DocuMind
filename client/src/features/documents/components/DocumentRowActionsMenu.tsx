import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  FileSearch,
  MoreVertical,
  Pencil,
  ScanText,
  Trash2,
} from 'lucide-react';
import type { DocumentDTO } from '@documind/shared';

interface DocumentRowActionsMenuProps {
  document: DocumentDTO;
  onEdit: (doc: DocumentDTO) => void;
  onRerunOcr: (doc: DocumentDTO) => void;
  onInspect: (documentId: string) => void;
  onDelete: (doc: DocumentDTO) => void;
}

const MENU_WIDTH = 176;
const ESTIMATED_MENU_HEIGHT = 176;
const VIEWPORT_PADDING = 8;

/**
 * Accessible kebab menu (three vertical dots) for secondary document row actions,
 * rendered in a viewport-aware portal with DocMind's standard transition curve.
 */
export function DocumentRowActionsMenu({
  document: doc,
  onEdit,
  onRerunOcr,
  onInspect,
  onDelete,
}: DocumentRowActionsMenuProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    originY: 'top' | 'bottom';
  }>({
    top: 0,
    left: 0,
    originY: 'top',
  });
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const canRerunOcr =
    doc.fileType === 'pdf' && (doc.status === 'completed' || doc.status === 'failed');

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < ESTIMATED_MENU_HEIGHT && rect.top > ESTIMATED_MENU_HEIGHT;

    const left = Math.max(
      VIEWPORT_PADDING,
      Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - VIEWPORT_PADDING)
    );
    if (openUpward) {
      setCoords({
        bottom: Math.max(VIEWPORT_PADDING, window.innerHeight - rect.top + 4),
        left,
        originY: 'bottom',
      });
    } else {
      setCoords({
        top: Math.max(VIEWPORT_PADDING, rect.bottom + 4),
        left,
        originY: 'top',
      });
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleScrollOrResize = () => setOpen(false);

    window.document.addEventListener('mousedown', handlePointerDown);
    window.document.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      window.document.removeEventListener('mousedown', handlePointerDown);
      window.document.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [open]);

  const handleAction = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`More actions for ${doc.originalFilename}`}
        title="More actions"
        onClick={() => setOpen((prev) => !prev)}
        className="w-8 h-8 rounded-md bg-surface text-on-surface-variant border border-outline hover:text-on-surface hover:bg-surface-subtle inline-flex items-center justify-center transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
      >
        <MoreVertical className="w-4 h-4" aria-hidden="true" />
      </button>

      {createPortal(
        <AnimatePresence>
          {open ? (
            <motion.div
              ref={menuRef}
              role="menu"
              aria-label={`Actions for ${doc.originalFilename}`}
              initial={{
                opacity: 0,
                scale: 0.96,
                y: coords.originY === 'bottom' ? 4 : -4,
              }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{
                opacity: 0,
                scale: 0.96,
                y: coords.originY === 'bottom' ? 4 : -4,
              }}
              transition={{ duration: 0.175, ease: [0.4, 0, 0.2, 1] }}
              style={{
                position: 'fixed',
                ...(coords.originY === 'bottom'
                  ? { bottom: coords.bottom }
                  : { top: coords.top }),
                left: coords.left,
                width: MENU_WIDTH,
                transformOrigin: coords.originY === 'bottom' ? 'bottom right' : 'top right',
              }}
              className="z-50 rounded-md border border-outline bg-surface shadow-md py-1 flex flex-col"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => handleAction(() => onEdit(doc))}
                aria-label={`Edit details and tags for ${doc.originalFilename}`}
                className="w-full px-3 py-2 text-left inline-flex items-center gap-2 font-t04 text-t04 text-on-surface hover:bg-surface-subtle transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:bg-surface-subtle"
              >
                <Pencil className="w-3.5 h-3.5 text-on-surface-variant shrink-0" aria-hidden="true" />
                <span>Edit</span>
              </button>

              {canRerunOcr ? (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleAction(() => onRerunOcr(doc))}
                  aria-label={`Re-run OCR for ${doc.originalFilename}`}
                  className="w-full px-3 py-2 text-left inline-flex items-center gap-2 font-t04 text-t04 text-on-surface hover:bg-surface-subtle transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:bg-surface-subtle"
                >
                  <ScanText className="w-3.5 h-3.5 text-on-surface-variant shrink-0" aria-hidden="true" />
                  <span>Re-run OCR</span>
                </button>
              ) : null}

              <button
                type="button"
                role="menuitem"
                onClick={() => handleAction(() => onInspect(doc.id))}
                className="w-full px-3 py-2 text-left inline-flex items-center gap-2 font-t04 text-t04 text-on-surface hover:bg-surface-subtle transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:bg-surface-subtle"
              >
                <FileSearch className="w-3.5 h-3.5 text-on-surface-variant shrink-0" aria-hidden="true" />
                <span>Inspect</span>
              </button>

              <div className="my-1 border-t border-outline" role="separator" />

              <button
                type="button"
                role="menuitem"
                onClick={() => handleAction(() => onDelete(doc))}
                aria-label={`Delete ${doc.originalFilename}`}
                className="w-full px-3 py-2 text-left inline-flex items-center gap-2 font-t04 text-t04 text-status-failed-text hover:bg-status-failed-bg transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:bg-status-failed-bg"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Delete</span>
              </button>
            </motion.div>
          ) : null}
        </AnimatePresence>,
        window.document.body
      )}
    </>
  );
}
