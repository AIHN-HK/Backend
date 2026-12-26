import { Inject, Injectable, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import WebSocket = require('ws');

import { AiStreamError } from './chat.errors';
import { AiStreamInput, AiStreamOutcome, isRecord } from './chat.contracts';
export { AiStreamError } from './chat.errors';
export type { AiStreamInput, AiStreamOutcome } from './chat.contracts';
export const AI_SOCKET_FACTORY = 'AI_SOCKET_FACTORY';
export type AiSocketFactory = (
  url: string,
  options: WebSocket.ClientOptions,
) => WebSocket;

@Injectable()
export class AiService implements OnModuleDestroy {
  // Process-local cancellation; deploy with a single BE worker (no distributed socket/event routing).
  private readonly active = new Map<
    number,
    { turnId: string; cancel: () => void }
  >();
  constructor(
    private readonly config: ConfigService,
    @Optional()
    @Inject(AI_SOCKET_FACTORY)
    private readonly factory?: AiSocketFactory,
  ) {}

  streamAsk(data: AiStreamInput): Promise<AiStreamOutcome> {
    if (data.signal?.aborted) return Promise.resolve('cancelled');
    if (this.active.has(data.sessionId)) {
      return Promise.reject(
        new AiStreamError('CHAT_BUSY', 'A turn is already active.'),
      );
    }
    const baseUrl = this.config.get<string>('AI_WS_URL');
    if (!baseUrl)
      return Promise.reject(
        new AiStreamError(
          'AI_NOT_CONFIGURED',
          'AI connection is not configured.',
        ),
      );
    const url = new URL(baseUrl);
    url.pathname =
      url.pathname.replace(/\/$/, '') + '/ws/chat/' + data.sessionId;

    return new Promise((resolve, reject) => {
      let settled = false;
      let socket: WebSocket;
      const timers: { connect?: NodeJS.Timeout; total?: NodeJS.Timeout } = {};
      let idleTimer: NodeJS.Timeout;
      let receivedLength = 0;
      const finish = (outcome: AiStreamOutcome, error?: AiStreamError) => {
        if (settled) return;
        settled = true;
        clearTimeout(timers.connect);
        clearTimeout(idleTimer);
        clearTimeout(timers.total);
        data.signal?.removeEventListener('abort', cancel);
        if (this.active.get(data.sessionId)?.turnId === data.turnId)
          this.active.delete(data.sessionId);
        if (socket) {
          if (socket.readyState === WebSocket.OPEN) socket.close();
          else if (socket.readyState !== WebSocket.CLOSED) socket.terminate();
        }
        if (error) reject(error);
        else resolve(outcome);
      };
      const fail = (code: string, message: string) =>
        finish('completed', new AiStreamError(code, message));
      const cancel = () => finish('cancelled');
      const resetIdle = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(
          () => fail('AI_TIMEOUT', 'AI stream timed out.'),
          this.config.get<number>('AI_IDLE_TIMEOUT_MS', 30000),
        );
      };
      this.active.set(data.sessionId, { turnId: data.turnId, cancel });
      data.signal?.addEventListener('abort', cancel, { once: true });
      if (data.signal?.aborted) {
        cancel();
        return;
      }
      try {
        const key = this.config.get<string>('INTERNAL_API_KEY');
        const options: WebSocket.ClientOptions = {
          maxPayload: 1024 * 1024,
          ...(key ? { headers: { 'x-internal-key': key } } : {}),
        };
        socket = this.factory
          ? this.factory(url.toString(), options)
          : new WebSocket(url, options);
      } catch {
        fail('AI_CONNECTION_FAILED', 'AI connection failed.');
        return;
      }
      timers.connect = setTimeout(
        () => fail('AI_TIMEOUT', 'AI connection timed out.'),
        this.config.get<number>('AI_CONNECT_TIMEOUT_MS', 10000),
      );
      timers.total = setTimeout(
        () => fail('AI_TIMEOUT', 'AI stream exceeded its duration limit.'),
        this.config.get<number>('AI_MAX_DURATION_MS', 120000),
      );
      socket.on('open', () => {
        if (settled) return;
        clearTimeout(timers.connect);
        resetIdle();
        try {
          socket.send(
            JSON.stringify({
              sessionId: data.sessionId,
              user_id: String(data.userId),
              message: data.message,
              profile_json: data.profile_json,
              test_json: data.test_json,
            }),
            (error) => {
              if (error)
                fail('AI_CONNECTION_FAILED', 'Could not send AI request.');
            },
          );
        } catch {
          fail('AI_CONNECTION_FAILED', 'Could not send AI request.');
        }
      });
      socket.on('message', (raw) => {
        if (settled) return;
        try {
          const payload: unknown = JSON.parse(raw.toString());
          if (
            !isRecord(payload) ||
            typeof payload.type !== 'string' ||
            ![
              'start',
              'token',
              'end',
              'error',
              'cancelled',
              'tool_start',
              'queued',
            ].includes(payload.type)
          ) {
            fail('AI_PROTOCOL_ERROR', 'AI returned an invalid frame.');
            return;
          }
          resetIdle();
          if (payload.type === 'cancelled') {
            cancel();
          } else if (
            payload.type === 'tool_start' ||
            payload.type === 'queued'
          ) {
            // Ignore legacy raw tool frames; never forward their input.
            return;
          } else if (payload.type === 'token') {
            if (typeof payload.content !== 'string') {
              fail('AI_PROTOCOL_ERROR', 'AI returned an invalid token.');
              return;
            }
            receivedLength += payload.content.length;
            if (receivedLength > 256000) {
              fail('AI_PROTOCOL_ERROR', 'AI response exceeded its size limit.');
              return;
            }
            if (
              typeof payload.tool === 'string' &&
              /^\w{1,64}$/.test(payload.tool)
            )
              data.onTool?.(payload.tool);
            data.onToken(payload.content);
          } else if (payload.type === 'end') {
            if (!receivedLength) {
              fail('AI_PROTOCOL_ERROR', 'AI returned an empty answer.');
              return;
            }
            finish('completed');
          } else if (payload.type === 'error') {
            fail('AI_REMOTE_ERROR', 'AI could not complete this turn.');
          }
        } catch {
          fail('AI_PROTOCOL_ERROR', 'AI returned an invalid frame.');
        }
      });
      socket.on('error', () =>
        fail('AI_CONNECTION_FAILED', 'AI connection failed.'),
      );
      socket.on('close', () => {
        if (!settled)
          fail(
            'AI_CONNECTION_CLOSED',
            'AI closed before completing this turn.',
          );
      });
    });
  }

  stopGeneration(sessionId: number, turnId?: string) {
    const current = this.active.get(sessionId);
    if (current && (!turnId || turnId === current.turnId)) current.cancel();
  }

  onModuleDestroy() {
    for (const current of this.active.values()) current.cancel();
  }
}
