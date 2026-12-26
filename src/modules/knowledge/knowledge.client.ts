import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Readable } from 'node:stream';

export interface KnowledgeRequest {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** Path below ETL-Service `/v1`, starting with `/`. */
  path: string;
  query?: Record<string, unknown>;
  /** Sent as JSON. */
  body?: unknown;
  /** Sent as is, without buffering it here. */
  stream?: { source: Readable; contentType: string; maxBytes: number };
  timeoutMs?: number;
}
export const KNOWLEDGE_UNAVAILABLE = {
  code: 'KNOWLEDGE_UNAVAILABLE',
  message: 'Chưa kết nối được kho tri thức. Bạn thử lại sau ít phút nhé.',
};
const DEFAULT_TIMEOUT_MS = 10_000;
// ETL-Service statuses the CMS explains to the admin; the rest become 503.
const PASSTHROUGH: Record<number, string> = {
  404: 'DOCUMENT_NOT_FOUND',
  409: 'DOCUMENT_CONFLICT',
  413: 'DOCUMENT_TOO_LARGE',
  415: 'DOCUMENT_TYPE_UNSUPPORTED',
  422: 'DOCUMENT_INVALID',
};

/** Server-side client for ETL-Service `/v1`. The internal key never reaches the browser. */
@Injectable()
export class KnowledgeClient {
  private readonly logger = new Logger(KnowledgeClient.name);
  constructor(private readonly config: ConfigService) {}

  /** Returns the successful ETL response with its body still unread. */
  async open(req: KnowledgeRequest): Promise<Response> {
    const base = this.config.get<string>('ETL_HTTP_URL');
    if (!base)
      throw new HttpException(
        {
          code: 'KNOWLEDGE_NOT_CONFIGURED',
          message: KNOWLEDGE_UNAVAILABLE.message,
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    const url = new URL(base);
    url.pathname = `${url.pathname.replace(/\/$/, '')}/v1${req.path}`;
    for (const [name, value] of Object.entries(req.query ?? {}))
      if (typeof value === 'string' && value !== '')
        url.searchParams.set(name, value);

    const headers: Record<string, string> = {};
    const key = this.config.get<string>('ETL_INTERNAL_API_KEY');
    if (key) headers['x-internal-key'] = key;
    const init: RequestInit & { duplex?: 'half' } = {
      method: req.method ?? 'GET',
      headers,
      signal: AbortSignal.timeout(req.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    };
    let oversized = false;
    if (req.stream) {
      const { source, maxBytes } = req.stream;
      async function* bounded() {
        let bytes = 0;
        // Preserve the incoming HTTP socket so Nest can send the 413 response.
        for await (const chunk of source.iterator({ destroyOnReturn: false })) {
          bytes += Buffer.byteLength(chunk);
          if (bytes > maxBytes) {
            oversized = true;
            throw new Error('Upload limit exceeded');
          }
          yield chunk;
        }
      }
      headers['content-type'] = req.stream.contentType;
      const boundedSource = Readable.from(bounded(), { objectMode: false });
      init.body = Readable.toWeb(boundedSource, {
        strategy: {
          highWaterMark: boundedSource.readableHighWaterMark,
          size: (chunk: Buffer) => chunk.byteLength,
        },
      }) as ReadableStream;
      init.duplex = 'half';
    } else if (req.body !== undefined) {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(req.body);
    }

    let response: Response;
    try {
      response = await fetch(url, init);
    } catch (error) {
      if (oversized) throw this.uploadTooLarge();
      throw this.unavailable('knowledge.request.failed', {
        method: init.method,
        reason: error instanceof Error ? error.name : 'UnknownError',
      });
    }
    if (oversized) throw this.uploadTooLarge();
    if (response.ok) return response;

    const payload: unknown = await response.json().catch(() => undefined);
    const code = PASSTHROUGH[response.status];
    if (!code)
      throw this.unavailable('knowledge.request.rejected', {
        status: response.status,
      });
    const detail =
      payload && typeof payload === 'object' && 'detail' in payload
        ? payload.detail
        : undefined;
    throw new HttpException(
      {
        code,
        message: typeof detail === 'string' ? detail : code,
        ...(detail !== undefined && typeof detail !== 'string'
          ? { errors: detail }
          : {}),
      },
      response.status,
    );
  }

  async request(req: KnowledgeRequest): Promise<unknown> {
    const response = await this.open(req);
    if (response.status === 204) return undefined;
    try {
      return (await response.json()) as unknown;
    } catch {
      throw this.unavailable('knowledge.response.invalid', {
        status: response.status,
      });
    }
  }

  private uploadTooLarge() {
    return new HttpException(
      {
        code: 'DOCUMENT_TOO_LARGE',
        message: 'File vượt quá dung lượng cho phép.',
      },
      HttpStatus.PAYLOAD_TOO_LARGE,
    );
  }

  private unavailable(event: string, details: Record<string, unknown>) {
    this.logger.warn(JSON.stringify({ event, ...details }));
    return new HttpException(
      KNOWLEDGE_UNAVAILABLE,
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }
}
