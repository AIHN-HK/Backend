import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type JourneyQuery = Record<string, string | number | undefined>;
export interface JourneyRequest {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Path below `/api/v1/journey/user-{id}`, starting with `/` or empty. */
  path?: string;
  query?: JourneyQuery;
  body?: unknown;
}
export const AI_UNAVAILABLE = {
  code: 'AI_UNAVAILABLE',
  message: 'Chưa kết nối được AIHN. Bạn thử lại sau ít phút nhé.',
};
// AI-Service statuses the page handles itself (FE-HANDOFF 4.4.6); the rest become 503.
const PASSTHROUGH: Record<number, string> = {
  404: 'JOURNEY_NOT_FOUND',
  409: 'JOURNEY_CONFLICT',
  422: 'JOURNEY_INVALID',
  423: 'CHAT_IN_PROGRESS',
};

export function studentKey(userId: number) {
  return `user-${userId}`;
}

/** Server-side client for AI-Service `/api/v1/journey/{student_key}`. The key never reaches the browser. */
@Injectable()
export class JourneyClient {
  private readonly logger = new Logger(JourneyClient.name);
  constructor(private readonly config: ConfigService) {}

  async request<T = unknown>(userId: number, req: JourneyRequest = {}) {
    const base = this.config.get<string>('AI_HTTP_URL');
    if (!base)
      throw new HttpException(
        { code: 'AI_NOT_CONFIGURED', message: AI_UNAVAILABLE.message },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    const url = new URL(base);
    url.pathname =
      url.pathname.replace(/\/$/, '') +
      `/api/v1/journey/${studentKey(userId)}${req.path ?? ''}`;
    for (const [name, value] of Object.entries(req.query ?? {}))
      if (value !== undefined && value !== '')
        url.searchParams.set(name, String(value));
    const headers: Record<string, string> = { accept: 'application/json' };
    const key = this.config.get<string>('INTERNAL_API_KEY');
    if (key) headers['x-internal-key'] = key;
    if (req.body !== undefined) headers['content-type'] = 'application/json';

    let response: Response;
    try {
      response = await fetch(url, {
        method: req.method ?? 'GET',
        headers,
        body: req.body === undefined ? undefined : JSON.stringify(req.body),
        signal: AbortSignal.timeout(
          this.config.get<number>('AI_HTTP_TIMEOUT_MS', 10000),
        ),
      });
    } catch (error) {
      this.logger.warn(
        JSON.stringify({
          event: 'journey.request.failed',
          method: req.method ?? 'GET',
          reason: error instanceof Error ? error.name : 'UnknownError',
        }),
      );
      throw new HttpException(AI_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
    }
    const text = await response.text();
    let payload: unknown = undefined;
    try {
      payload = text ? JSON.parse(text) : undefined;
    } catch {
      payload = undefined;
    }
    if (response.ok) return payload as T;

    const code = PASSTHROUGH[response.status];
    if (!code) {
      this.logger.warn(
        JSON.stringify({
          event: 'journey.request.rejected',
          status: response.status,
        }),
      );
      throw new HttpException(AI_UNAVAILABLE, HttpStatus.SERVICE_UNAVAILABLE);
    }
    const detail =
      payload && typeof payload === 'object' && 'detail' in payload
        ? (payload as { detail: unknown }).detail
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

  isConfigured() {
    return !!this.config.get<string>('AI_HTTP_URL');
  }

  /** Erase everything AI-Service holds for the student (journey, chat history, safety events). */
  deleteStudent(userId: number) {
    return this.request(userId, { method: 'DELETE' });
  }
}
