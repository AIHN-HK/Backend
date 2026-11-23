import sharpModule = require('sharp');
import { BadRequestException } from '@nestjs/common';

// Sharp 0.35 publishes separate CJS/ESM declarations. The repository's legacy
// TS module resolution sees the ESM declaration while Node loads the callable
// CJS export. Keep this vendor interop at the image boundary.
const sharp = sharpModule as unknown as typeof import('sharp').default;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export async function normalizeStoredImage(
  file: { buffer: Buffer; mimetype: string } | undefined,
  size: number,
  fit: 'cover' | 'inside',
) {
  if (!file?.buffer.length || file.buffer.length > MAX_IMAGE_BYTES)
    throw new BadRequestException('Chọn ảnh JPG, PNG hoặc WebP tối đa 5 MB.');
  try {
    const input = sharp(file.buffer, { limitInputPixels: 16_000_000 });
    const { format, pages } = await input.metadata();
    const allowed = new Map([
      ['jpeg', 'image/jpeg'],
      ['png', 'image/png'],
      ['webp', 'image/webp'],
    ]);
    if (!format || allowed.get(format) !== file.mimetype || (pages ?? 1) > 1)
      throw new Error('Unsupported image');
    return await input
      .rotate()
      .resize(size, size, { fit, withoutEnlargement: fit === 'inside' })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    throw new BadRequestException(
      'Ảnh không hợp lệ. Chọn ảnh JPG, PNG hoặc WebP tĩnh.',
    );
  }
}
