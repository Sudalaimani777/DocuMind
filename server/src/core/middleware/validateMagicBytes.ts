import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { fileTypeFromBuffer } from 'file-type';
import sanitizeFilename from 'sanitize-filename';
import type { DocumentFormat } from '@documind/shared';
import { BadRequestError } from '../errors/AppError.js';
import { BINARY_DOCUMENT_MIME_MAP } from './upload.middleware.js';

const TEXT_EXTENSION_FORMAT_MAP: Record<string, DocumentFormat> = {
  '.md': 'md',
  '.txt': 'txt',
  '.csv': 'csv',
};

const TEXT_CANONICAL_MIME_MAP: Record<string, string> = {
  md: 'text/markdown',
  txt: 'text/plain',
  csv: 'text/csv',
};

export interface ValidatedUploadFile {
  buffer: Buffer;
  size: number;
  sanitizedFilename: string;
  fileType: DocumentFormat;
  detectedMime: string;
}

declare global {
  namespace Express {
    interface Request {
      validatedFiles?: ValidatedUploadFile[];
    }
  }
}

/**
 * Inspects binary magic bytes of uploaded memory buffers using file-type
 * and rejects spoofed or unsupported file signatures.
 */
export async function validateMagicBytes(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) {
      throw new BadRequestError('No files uploaded. Please attach at least one document.');
    }

    const validatedFiles: ValidatedUploadFile[] = [];

    for (const file of files) {
      const baseName = path.posix.basename(file.originalname.replace(/\\/g, '/'));
      const cleanedName = sanitizeFilename(baseName).replace(/\.{2,}/g, '.').trim();
      const ext = path.posix.extname(cleanedName).toLowerCase();

      const detected = await fileTypeFromBuffer(file.buffer);

      if (detected) {
        const mappedFormat = BINARY_DOCUMENT_MIME_MAP[detected.mime];
        if (!mappedFormat || TEXT_EXTENSION_FORMAT_MAP[ext]) {
          throw new BadRequestError(
            `Invalid file signature for "${file.originalname}". Binary contents do not match an allowed document format.`
          );
        }

        const sanitizedFilename = cleanedName.length > 0 ? cleanedName : `document.${mappedFormat}`;
        validatedFiles.push({
          buffer: file.buffer,
          size: file.size,
          sanitizedFilename,
          fileType: mappedFormat,
          detectedMime: detected.mime,
        });
        continue;
      }

      const textFormat = TEXT_EXTENSION_FORMAT_MAP[ext];
      if (!textFormat) {
        throw new BadRequestError(
          `Invalid file signature for "${file.originalname}". Contents do not match PDF, DOCX, XLSX, PPTX, MD, TXT, or CSV.`
        );
      }

      if (file.buffer.includes(0x00)) {
        throw new BadRequestError(
          `Invalid text file "${file.originalname}". Binary null bytes are not allowed.`
        );
      }

      let decoded: string;
      try {
        decoded = new TextDecoder('utf-8', { fatal: true }).decode(file.buffer);
      } catch {
        throw new BadRequestError(
          `Invalid text encoding for "${file.originalname}". File must be valid UTF-8.`
        );
      }

      if (decoded.trim().length === 0) {
        throw new BadRequestError(
          `Empty file "${file.originalname}". Text documents must contain non-whitespace content.`
        );
      }

      const sanitizedFilename = cleanedName.length > 0 ? cleanedName : `document.${textFormat}`;
      validatedFiles.push({
        buffer: file.buffer,
        size: file.size,
        sanitizedFilename,
        fileType: textFormat,
        detectedMime: TEXT_CANONICAL_MIME_MAP[textFormat],
      });
    }

    req.validatedFiles = validatedFiles;
    next();
  } catch (error) {
    next(error);
  }
}
