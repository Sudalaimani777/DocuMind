import { describe, it, expect, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import { validateMagicBytes } from '../src/core/middleware/validateMagicBytes.js';
import { BadRequestError } from '../src/core/errors/AppError.js';

function createMockFile(
  originalname: string,
  buffer: Buffer,
  mimetype = 'application/octet-stream'
): Express.Multer.File {
  return {
    fieldname: 'files',
    originalname,
    encoding: '7bit',
    mimetype,
    size: buffer.length,
    buffer,
    stream: null as unknown as Express.Multer.File['stream'],
    destination: '',
    filename: originalname,
    path: '',
  };
}

async function runValidateMagicBytes(files: Express.Multer.File[]) {
  const req = { files } as unknown as Request;
  const res = {} as Response;
  const next = vi.fn() as unknown as NextFunction & ReturnType<typeof vi.fn>;

  await validateMagicBytes(req, res, next);
  return { req, next };
}

describe('validateMagicBytes', () => {
  it('accepts valid UTF-8 .md, .txt, and .csv files', async () => {
    const mdBuffer = Buffer.from('# Heading\n\nSome markdown content.\n', 'utf-8');
    const txtBuffer = Buffer.from('Plain text document content.\nLine 2.', 'utf-8');
    const csvBuffer = Buffer.from('name,role\nAlice,Engineer\nBob,Designer', 'utf-8');

    const { req, next } = await runValidateMagicBytes([
      createMockFile('notes.md', mdBuffer, 'text/markdown'),
      createMockFile('readme.txt', txtBuffer, 'text/plain'),
      createMockFile('team.csv', csvBuffer, 'text/csv'),
    ]);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(req.validatedFiles).toHaveLength(3);
    expect(req.validatedFiles?.[0]).toMatchObject({
      sanitizedFilename: 'notes.md',
      fileType: 'md',
      detectedMime: 'text/markdown',
    });
    expect(req.validatedFiles?.[1]).toMatchObject({
      sanitizedFilename: 'readme.txt',
      fileType: 'txt',
      detectedMime: 'text/plain',
    });
    expect(req.validatedFiles?.[2]).toMatchObject({
      sanitizedFilename: 'team.csv',
      fileType: 'csv',
      detectedMime: 'text/csv',
    });
  });

  it('keeps existing binary PDF validation intact', async () => {
    const pdfBuffer = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');
    const { req, next } = await runValidateMagicBytes([
      createMockFile('report.pdf', pdfBuffer, 'application/pdf'),
    ]);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(req.validatedFiles?.[0]).toMatchObject({
      sanitizedFilename: 'report.pdf',
      fileType: 'pdf',
      detectedMime: 'application/pdf',
    });
  });

  it('rejects a PNG binary disguised as fake.txt with BadRequestError', async () => {
    // Minimal PNG magic header (89 50 4E 47 0D 0A 1A 0A) + IHDR chunk
    const pngBuffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const { next } = await runValidateMagicBytes([
      createMockFile('fake.txt', pngBuffer, 'text/plain'),
    ]);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(BadRequestError);
  });

  it('rejects a PDF binary disguised as fake.txt with BadRequestError', async () => {
    const pdfBuffer = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');
    const { next } = await runValidateMagicBytes([
      createMockFile('fake.txt', pdfBuffer, 'text/plain'),
    ]);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(BadRequestError);
  });

  it('rejects a text file containing 0x00 null bytes with BadRequestError', async () => {
    const nullByteBuffer = Buffer.from('hello\x00world', 'utf-8');
    const { next } = await runValidateMagicBytes([
      createMockFile('binary.txt', nullByteBuffer, 'text/plain'),
    ]);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(BadRequestError);
  });

  it('rejects invalid UTF-8 byte sequences in bad.csv with BadRequestError', async () => {
    const invalidUtf8Buffer = Buffer.from([0xc3, 0x28]);
    const { next } = await runValidateMagicBytes([
      createMockFile('bad.csv', invalidUtf8Buffer, 'text/csv'),
    ]);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(BadRequestError);
  });

  it('rejects an empty or whitespace-only .md file with BadRequestError', async () => {
    const whitespaceBuffer = Buffer.from('   \n\t\r\n  ', 'utf-8');
    const { next } = await runValidateMagicBytes([
      createMockFile('empty.md', whitespaceBuffer, 'text/markdown'),
    ]);

    expect(next).toHaveBeenCalledTimes(1);
    const err = next.mock.calls[0][0];
    expect(err).toBeInstanceOf(BadRequestError);
  });
});
