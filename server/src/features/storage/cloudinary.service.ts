import crypto from 'node:crypto';
import { Readable, type Writable } from 'node:stream';
import { v2 as cloudinary, type UploadApiResponse } from 'cloudinary';
import { unifiedConfig } from '../../core/config/unifiedConfig.js';

cloudinary.config({
  cloud_name: unifiedConfig.cloudinary.cloudName,
  api_key: unifiedConfig.cloudinary.apiKey,
  api_secret: unifiedConfig.cloudinary.apiSecret,
  secure: true,
});

export interface CloudinaryUploadResult {
  publicId: string;
  secureUrl: string;
  bytes: number;
}

export interface CloudinaryUploadOptions {
  resource_type: 'raw' | 'image';
  folder: string;
  public_id: string;
  overwrite: boolean;
  invalidate?: boolean;
  transformation?: Array<Record<string, unknown>>;
}

export interface CloudinaryUploader {
  upload_stream(
    options: CloudinaryUploadOptions,
    callback: (error?: unknown, result?: Pick<UploadApiResponse, 'public_id' | 'secure_url' | 'bytes'>) => void
  ): Writable;
  destroy(publicId: string, options: { resource_type: 'raw' | 'image'; invalidate?: boolean }): Promise<unknown>;
}

/**
 * Streams raw documents and profile images directly to Cloudinary without local disk persistence.
 */
export class CloudinaryService {
  constructor(
    private readonly uploader: CloudinaryUploader = cloudinary.uploader as unknown as CloudinaryUploader
  ) {}

  private uploadStream(
    buffer: Buffer,
    options: CloudinaryUploadOptions
  ): Promise<CloudinaryUploadResult> {
    return new Promise((resolve, reject) => {
      const uploadStream = this.uploader.upload_stream(options, (error, result) => {
        if (error || !result) {
          reject(
            error instanceof Error
              ? error
              : new Error('Cloudinary upload failed or returned empty response')
          );
          return;
        }

        resolve({
          publicId: result.public_id,
          secureUrl: result.secure_url,
          bytes: result.bytes,
        });
      });

      Readable.from(buffer).pipe(uploadStream);
    });
  }

  async uploadRaw(buffer: Buffer): Promise<CloudinaryUploadResult> {
    return this.uploadStream(buffer, {
      resource_type: 'raw',
      folder: 'documind',
      public_id: crypto.randomUUID(),
      overwrite: false,
    });
  }

  async uploadImage(buffer: Buffer, publicId: string): Promise<CloudinaryUploadResult> {
    return this.uploadStream(buffer, {
      resource_type: 'image',
      folder: 'documind/profiles',
      public_id: publicId,
      overwrite: true,
      invalidate: true,
      transformation: [
        { width: 1600, height: 1600, crop: 'limit', quality: 'auto', fetch_format: 'auto' },
      ],
    });
  }

  async deleteRaw(publicId: string): Promise<void> {
    await this.uploader.destroy(publicId, { resource_type: 'raw' });
  }

  async deleteImage(publicId: string): Promise<void> {
    await this.uploader.destroy(publicId, { resource_type: 'image', invalidate: true });
  }
}

export const cloudinaryService = new CloudinaryService();
