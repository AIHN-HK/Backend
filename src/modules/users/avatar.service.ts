import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  MAX_IMAGE_BYTES,
  normalizeStoredImage,
} from '../../core/utils/stored-image';

export const AVATAR_DIRECTORY = Symbol('AVATAR_DIRECTORY');
export const MAX_AVATAR_BYTES = MAX_IMAGE_BYTES;

@Injectable()
export class AvatarService {
  constructor(@Inject(AVATAR_DIRECTORY) private readonly directory: string) {}

  private filename(userId: number) {
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      throw new BadRequestException('Invalid avatar owner');
    }
    return join(this.directory, `${userId}.webp`);
  }

  async read(userId: number): Promise<Buffer> {
    try {
      return await readFile(this.filename(userId));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new NotFoundException('Chưa có ảnh đại diện.');
      }
      throw error;
    }
  }

  async save(userId: number, file?: { buffer: Buffer; mimetype: string }) {
    const destination = this.filename(userId);
    const image = await normalizeStoredImage(file, 512, 'cover');
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const temporary = join(this.directory, `.${userId}-${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, image, { flag: 'wx', mode: 0o600 });
      // Atomic replacement keeps the previous avatar intact if writing fails.
      await rename(temporary, destination);
    } finally {
      await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    return { saved: true };
  }

  async remove(userId: number): Promise<void> {
    await unlink(this.filename(userId)).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') throw error;
      },
    );
  }
}
