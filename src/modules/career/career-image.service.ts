import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  MAX_IMAGE_BYTES,
  normalizeStoredImage,
} from '../../core/utils/stored-image';
import { CareerRepository } from './career.repository';
import { careerView } from './career.service';

export const CAREER_IMAGE_DIRECTORY = Symbol('CAREER_IMAGE_DIRECTORY');

@Injectable()
export class CareerImageService {
  private readonly logger = new Logger(CareerImageService.name);

  constructor(
    private readonly careers: CareerRepository,
    @Inject(CAREER_IMAGE_DIRECTORY) private readonly directory: string,
  ) {}

  private path(key: string | null | undefined) {
    return key && /^[a-f0-9-]{36}\.webp$/.test(key)
      ? join(this.directory, key)
      : null;
  }

  private async removeFile(key: string | null) {
    const path = this.path(key);
    if (!path) return;
    try {
      await unlink(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
        this.logger.warn('Could not remove an unused career image');
    }
  }

  async read(id: string, admin: boolean) {
    const career = await this.careers.career(id, admin);
    const path = this.path(career?.imageKey);
    if (!path) throw new NotFoundException('Chưa có ảnh nghề.');
    try {
      return await readFile(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        throw new NotFoundException('Chưa có ảnh nghề.');
      throw error;
    }
  }

  async save(
    id: string,
    revision: number,
    alt: unknown,
    actor: number,
    file?: Express.Multer.File,
  ) {
    if (typeof alt !== 'string' || !alt.trim() || alt.trim().length > 240)
      throw new BadRequestException('Nhập mô tả ảnh từ 1 đến 240 ký tự.');
    if (file && file.buffer.length > MAX_IMAGE_BYTES)
      throw new PayloadTooLargeException('Ảnh nghề tối đa 5 MB.');
    const image = await normalizeStoredImage(file, 1600, 'inside');
    const key = `${randomUUID()}.webp`;
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    try {
      await writeFile(join(this.directory, key), image, {
        flag: 'wx',
        mode: 0o600,
      });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST')
        await this.removeFile(key);
      throw error;
    }
    try {
      const { before, after } = await this.careers.updateImage(
        id,
        revision,
        {
          imageKey: key,
          imageAlt: alt.trim(),
        },
        actor,
      );
      await this.removeFile(before.imageKey);
      return careerView(after, true);
    } catch (error) {
      // Keep the file when a lost DB response leaves the commit outcome unknown.
      const current = await this.careers
        .career(id, true)
        .catch(() => undefined);
      if (current !== undefined && current?.imageKey !== key)
        await this.removeFile(key);
      throw error;
    }
  }

  async remove(id: string, revision: number, actor: number) {
    const { before, after } = await this.careers.updateImage(
      id,
      revision,
      {
        imageKey: null,
        imageAlt: null,
      },
      actor,
    );
    await this.removeFile(before.imageKey);
    return careerView(after, true);
  }
}
