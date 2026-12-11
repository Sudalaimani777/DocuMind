import type { NextFunction, Request, Response } from 'express';
import { fileTypeFromBuffer } from 'file-type';
import multer, { MulterError, type FileFilterCallback } from 'multer';
import { BadRequestError } from '../errors/AppError.js';

export const MAX_PROFILE_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PROFILE_IMAGE_SIZE_BYTES,
    files: 2,
  },
  fileFilter(_req: Request, file: Express.Multer.File, callback: FileFilterCallback) {
    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
      callback(new BadRequestError('Unsupported image format. Allowed: JPG, PNG, WebP.'));
      return;
    }
    callback(null, true);
  },
});

const uploadFieldsHandler = upload.fields([
  { name: 'avatar', maxCount: 1 },
  { name: 'cover', maxCount: 1 },
]);

/**
 * Parses profile avatar/cover uploads in memory with a strict 5MB per-file limit.
 */
export function uploadProfileMediaMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  uploadFieldsHandler(req, res, (err: unknown) => {
    if (err instanceof MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(new BadRequestError('Image exceeds the 5MB maximum size limit.'));
        return;
      }
      next(new BadRequestError(err.message));
      return;
    }
    if (err) {
      next(err);
      return;
    }
    next();
  });
}

/**
 * Verifies binary magic bytes of uploaded profile images using file-type.
 */
export async function validateImageMagicBytes(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const allFiles = [...(files?.avatar ?? []), ...(files?.cover ?? [])];
    if (allFiles.length === 0) {
      next(new BadRequestError('Please attach an avatar or cover image.'));
      return;
    }

    for (const file of allFiles) {
      const detected = await fileTypeFromBuffer(file.buffer);
      if (!detected || !ALLOWED_IMAGE_MIME_TYPES.has(detected.mime)) {
        next(
          new BadRequestError(
            `File "${file.originalname}" is not a valid JPG, PNG, or WebP image.`
          )
        );
        return;
      }
    }

    next();
  } catch (error) {
    next(error);
  }
}
