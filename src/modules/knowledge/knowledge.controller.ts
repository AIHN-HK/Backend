import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Logger,
  NotFoundException,
  Param,
  Patch,
  PayloadTooLargeException,
  Post,
  Query,
  Req,
  Res,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';
import { CurrentUser } from '../../core/decorators/current-user.decorator';
import { Roles } from '../../core/decorators/roles.decorator';
import { UserRole } from '../../core/types/user.type';
import { KnowledgeClient } from './knowledge.client';

// ETL-Service accepts files up to 200 MB; the margin covers the other form fields.
const MAX_UPLOAD_BYTES = 201 * 1024 * 1024;
const TRANSFER_TIMEOUT_MS = 5 * 60_000;
// Search waits for an embedding call to OpenAI.
const SEARCH_TIMEOUT_MS = 25_000;

function document(id: string, action = '') {
  // Also keeps "." and ".." from changing the ETL path.
  if (!/^[\w-]{1,64}$/.test(id))
    throw new NotFoundException({
      code: 'DOCUMENT_NOT_FOUND',
      message: 'Không tìm thấy tài liệu.',
    });
  return `/documents/${id}${action}`;
}
function object(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('Body must be a JSON object.');
  return value;
}

/** Admin-only pass-through to ETL-Service `/v1`, which validates the data itself. */
@ApiTags('admin')
@ApiBearerAuth('JWT-auth')
@Roles(UserRole.ADMIN)
@Controller('admin/knowledge')
export class KnowledgeController {
  private readonly logger = new Logger(KnowledgeController.name);
  constructor(private readonly knowledge: KnowledgeClient) {}

  @Get('stats')
  stats() {
    return this.knowledge.request({ path: '/stats' });
  }

  @Get('categories')
  categories() {
    return this.knowledge.request({ path: '/categories' });
  }

  @Get('documents')
  list(@Query() query: Record<string, unknown>) {
    const { status, category, source_type, q, page, size } = query;
    return this.knowledge.request({
      path: '/documents',
      query: { status, category, source_type, q, page, size },
    });
  }

  @Post('documents')
  @HttpCode(202)
  @ApiConsumes('multipart/form-data')
  async upload(@Req() request: Request, @CurrentUser('id') actorId: number) {
    const contentType = request.headers['content-type'] ?? '';
    if (!/^multipart\/form-data;/i.test(contentType))
      throw new UnsupportedMediaTypeException('Expected multipart/form-data.');
    if (Number(request.headers['content-length']) > MAX_UPLOAD_BYTES)
      throw new PayloadTooLargeException({
        code: 'DOCUMENT_TOO_LARGE',
        message: 'File vượt quá dung lượng cho phép.',
      });
    const created = await this.knowledge.request({
      method: 'POST',
      path: '/documents',
      stream: { source: request, contentType, maxBytes: MAX_UPLOAD_BYTES },
      timeoutMs: TRANSFER_TIMEOUT_MS,
    });
    this.record(actorId, 'upload', (created as { id?: string })?.id);
    return created;
  }

  @Get('documents/:id')
  get(@Param('id') id: string) {
    return this.knowledge.request({ path: document(id) });
  }

  @Patch('documents/:id')
  async update(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser('id') actorId: number,
  ) {
    const updated = await this.knowledge.request({
      method: 'PATCH',
      path: document(id),
      body: object(body),
    });
    this.record(actorId, 'update', id);
    return updated;
  }

  @Delete('documents/:id')
  async remove(@Param('id') id: string, @CurrentUser('id') actorId: number) {
    await this.knowledge.request({ method: 'DELETE', path: document(id) });
    this.record(actorId, 'delete', id);
    return { id };
  }

  @Post('documents/:id/publish')
  @HttpCode(200)
  publish(@Param('id') id: string, @CurrentUser('id') actorId: number) {
    return this.act(id, 'publish', actorId);
  }

  @Post('documents/:id/unpublish')
  @HttpCode(200)
  unpublish(@Param('id') id: string, @CurrentUser('id') actorId: number) {
    return this.act(id, 'unpublish', actorId);
  }

  @Post('documents/:id/reprocess')
  @HttpCode(202)
  reprocess(@Param('id') id: string, @CurrentUser('id') actorId: number) {
    return this.act(id, 'reprocess', actorId);
  }

  @Get('documents/:id/chunks')
  chunks(
    @Param('id') id: string,
    @Query('offset') offset?: unknown,
    @Query('limit') limit?: unknown,
  ) {
    return this.knowledge.request({
      path: document(id, '/chunks'),
      query: { offset, limit },
    });
  }

  @Get('documents/:id/file')
  async file(@Param('id') id: string, @Res() response: Response) {
    const upstream = await this.knowledge.open({
      path: document(id, '/file'),
      timeoutMs: TRANSFER_TIMEOUT_MS,
    });
    for (const name of ['content-length', 'content-disposition']) {
      const value = upstream.headers.get(name);
      if (value) response.setHeader(name, value);
    }
    // An uploaded file is only ever downloaded, never rendered on this origin.
    response.setHeader('Content-Type', 'application/octet-stream');
    response.setHeader('Cache-Control', 'private, no-store');
    try {
      await pipeline(
        Readable.fromWeb(upstream.body as unknown as ReadableStream),
        response,
      );
    } catch {
      // Headers are already sent: the browser sees an incomplete download.
      response.destroy();
    }
  }

  @Post('search')
  @HttpCode(200)
  search(@Body() body: unknown) {
    return this.knowledge.request({
      method: 'POST',
      path: '/search',
      body: object(body),
      timeoutMs: SEARCH_TIMEOUT_MS,
    });
  }

  private async act(id: string, action: string, actorId: number) {
    const result = await this.knowledge.request({
      method: 'POST',
      path: document(id, `/${action}`),
    });
    this.record(actorId, action, id);
    return result;
  }

  private record(actorId: number, action: string, documentId?: string) {
    this.logger.log(
      JSON.stringify({
        event: 'knowledge.changed',
        actorId,
        action,
        documentId,
      }),
    );
  }
}
