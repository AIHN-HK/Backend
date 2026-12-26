import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  MessageBody,
  ConnectedSocket,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { ChatService } from './chat.service';

import {
  ConflictException,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ChatTurnService } from './chat-turn.service';
import { ChatRepository } from './chat.repository';
import { AttemptRepository } from '../attempt';
import { AuthAccessService } from '../auth/auth-access.service';
import { JwtService } from '@nestjs/jwt';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { OnEvent } from '@nestjs/event-emitter';
import { allowedOrigins } from '../../core/config/cors.options';
import {
  ChatEndEvent,
  ChatTokenEvent,
  ChatToolEvent,
  hasSessionId,
  isChatMessage,
  isRecord,
} from './chat.contracts';
@WebSocketGateway({
  cors: {
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      const rule = allowedOrigins(
        process.env.CORS_ORIGINS,
        process.env.NODE_ENV === 'production',
      );
      if (rule === true) {
        callback(null, true);
        return;
      }
      if (rule === false) {
        callback(null, !origin);
        return;
      }
      callback(null, !origin || rule.includes(origin));
    },
    credentials: true,
  },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(ChatGateway.name);
  @WebSocketServer()
  server: Server;
  constructor(
    private chatService: ChatService,
    private readonly repository: ChatRepository,
    private jwtService: JwtService,
    @InjectQueue('ai-chat-queue') private aiChatQueue: Queue,
    private readonly turns: ChatTurnService,
    private readonly attempts: AttemptRepository,
    private readonly access: AuthAccessService,
  ) {}
  // Single BE worker only: Bull progress events and socket routing are process-local.
  private generatingMap = new Map<number, string>();
  async handleConnection(client: Socket) {
    let stage: 'auth' | 'service' = 'auth';
    try {
      const token = client.handshake.auth.token;

      if (!token) {
        this.logger.warn(`Connection rejected: No token provided`);
        client.emit('error', {
          code: 'CHAT_AUTH_REQUIRED',
          message: 'Authentication failed',
        });
        client.disconnect();
        return;
      }

      const payload = this.jwtService.verify(token);
      await this.access.assertActive(payload);
      stage = 'service';
      const owner = await this.repository.findUser(payload.userId);
      if (!owner) {
        stage = 'auth';
        throw new Error('User not found');
      }
      client.data.user = payload;
      const userId = payload.userId;

      const attempt = await this.attempts.latestCompleted(userId);

      if (!attempt) {
        this.logger.warn(
          `Connection rejected: No attempt found for user ${userId}`,
        );
        client.emit('error', {
          code: 'ASSESSMENT_REQUIRED',
          message: 'Làm trắc nghiệm Holland trước khi trò chuyện.',
        });
        client.disconnect();
        return;
      }

      // One chat per student: every connection reopens the same session.
      const session = await this.chatService.openStudentSession(
        userId,
        client.id,
      );

      client.data.sessionId = session.id;
      client.join(`session-${session.id}`);
      client.emit('connected', {
        sessionId: session.id,
        userID: session.userId,
        attemptId: attempt.id,
        title: session.title,
      });
    } catch (error) {
      const httpStatus =
        error instanceof HttpException ? error.getStatus() : undefined;
      const isAuthFailure =
        httpStatus === HttpStatus.UNAUTHORIZED ||
        httpStatus === HttpStatus.FORBIDDEN ||
        (stage === 'auth' && !(error instanceof HttpException));
      if (isAuthFailure) {
        this.logger.warn('Chat connection rejected: authentication failed');
        client.emit('error', {
          code: 'CHAT_AUTH_REQUIRED',
          message: 'Authentication failed',
        });
      } else {
        const err = error as { name?: string; code?: string };
        this.logger.error(
          JSON.stringify({
            event: 'chat.connect.unavailable',
            error: err?.name || 'Error',
            code: typeof err?.code === 'string' ? err.code : undefined,
          }),
        );
        client.emit('error', {
          code: 'CHAT_UNAVAILABLE',
          message: 'Chat service temporarily unavailable',
        });
      }
      client.disconnect();
    }
  }

  async handleDisconnect(client: Socket) {
    const sessionId = client.data.sessionId;

    if (!sessionId) {
      this.logger.warn(`Disconnect without sessionId, socket: ${client.id}`);
      return;
    }

    try {
      await this.chatService.closeSession(sessionId, client.id);
    } catch (error) {
      this.logger.warn(
        `Failed to close session ${sessionId} on disconnect: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
    this.logger.warn(`WS client disconnected: ${client.id}`);
  }

  private async authorizeSession(socket: Socket, sessionId: number) {
    try {
      const payload = this.jwtService.verify(socket.handshake.auth.token);
      await this.access.assertActive(payload);
      if (payload.userId !== socket.data.user?.userId)
        throw new Error('Account changed');
      const user = await this.repository.findUser(payload.userId);
      if (!user) throw new Error('User not found');
      await this.chatService.assertSessionOwner(sessionId, payload.userId);
      return true;
    } catch {
      socket.emit('error', {
        message: 'Session access denied or authentication expired',
      });
      return false;
    }
  }

  @SubscribeMessage('refresh_auth')
  async handleRefreshAuth(
    @MessageBody() data: unknown,
    @ConnectedSocket() socket: Socket,
  ) {
    try {
      if (!isRecord(data) || typeof data.token !== 'string' || !data.token)
        throw new Error('Invalid token');
      const payload = this.jwtService.verify(data.token);
      await this.access.assertActive(payload);
      if (payload.userId !== socket.data.user?.userId)
        throw new Error('Account changed');
      const user = await this.repository.findUser(payload.userId);
      if (!user) throw new Error('User not found');
      socket.handshake.auth.token = data.token;
      socket.emit('auth_refreshed');
    } catch {
      socket.emit('error', { message: 'Authentication renewal rejected' });
    }
  }

  @SubscribeMessage('ask')
  async handleAsk(
    @MessageBody()
    data: unknown,
    @ConnectedSocket() socket: Socket,
  ) {
    if (!hasSessionId(data)) {
      socket.emit('error', {
        message: 'Session access denied or authentication expired',
      });
      return;
    }
    if (!(await this.authorizeSession(socket, data.sessionId))) return;
    if (!isChatMessage(data)) {
      socket.emit('error', {
        code: 'INVALID_CHAT_MESSAGE',
        message: 'Message must contain 1–5000 characters.',
      });
      return;
    }
    if (socket.data.sessionId !== data.sessionId) {
      if (socket.data.sessionId)
        socket.leave(`session-${socket.data.sessionId}`);
      socket.join(`session-${data.sessionId}`);
      socket.data.sessionId = data.sessionId;
    }
    let turnId: string | undefined;
    let quotaTaken = false;
    try {
      turnId = await this.turns.reserve(data.sessionId);
      if (!(await this.turns.takeDailyQuota(socket.data.user.userId)))
        throw new HttpException(
          'Bạn đã dùng hết 30 lượt hỏi trong 24 giờ. Hãy thử lại sau.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      quotaTaken = true;
      this.generatingMap.set(data.sessionId, turnId);
      await this.aiChatQueue.add(
        'process-ask',
        {
          sessionId: data.sessionId,
          turnId,
          content: data.content,
          userId: socket.data.user.userId,
        },
        {
          jobId: turnId,
          attempts: 1,
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      );
      socket.emit('queue_joined', {
        sessionId: data.sessionId,
        turnId,
        message: 'Hệ thống đang xử lý yêu cầu, vui lòng chờ...',
      });
    } catch (error) {
      if (quotaTaken) {
        await this.turns
          .refundDailyQuota?.(socket.data.user.userId)
          .catch(() => undefined);
      }
      if (turnId) {
        await this.turns.release(data.sessionId, turnId).catch(() => undefined);
        if (this.generatingMap.get(data.sessionId) === turnId)
          this.generatingMap.delete(data.sessionId);
      }
      if (
        error instanceof HttpException &&
        error.getStatus() === HttpStatus.TOO_MANY_REQUESTS
      ) {
        socket.emit('error', {
          code: 'CHAT_QUOTA_EXCEEDED',
          message: error.message,
        });
        return;
      }
      socket.emit('error', {
        code:
          error instanceof ConflictException
            ? 'CHAT_BUSY'
            : 'CHAT_QUEUE_UNAVAILABLE',
        message:
          error instanceof ConflictException
            ? 'Một lượt chat đang chờ hoặc đang chạy.'
            : 'Hàng đợi chat tạm thời không khả dụng.',
      });
    }
  }
  @OnEvent('chat.token')
  handleChatToken(payload: ChatTokenEvent) {
    if (this.generatingMap.get(payload.sessionId) !== payload.turnId) return;
    this.server.to(`session-${payload.sessionId}`).emit('answer_token', {
      sessionId: payload.sessionId,
      content: payload.token,
      turnId: payload.turnId,
    });
  }
  @OnEvent('chat.tool')
  handleChatTool(payload: ChatToolEvent) {
    if (this.generatingMap.get(payload.sessionId) !== payload.turnId) return;
    this.server.to(`session-${payload.sessionId}`).emit('answer_tool', payload);
  }
  @OnEvent('chat.end')
  handleChatEnd(payload: ChatEndEvent) {
    if (this.generatingMap.get(payload.sessionId) !== payload.turnId) return;
    this.generatingMap.delete(payload.sessionId);
    this.server.to(`session-${payload.sessionId}`).emit('answer_end', payload);
    if (payload.status === 'failed')
      this.server
        .to(`session-${payload.sessionId}`)
        .emit('answer_error', payload);
  }

  @SubscribeMessage('stop_generation')
  async handleStop(
    @MessageBody() data: unknown,
    @ConnectedSocket() socket: Socket,
  ) {
    if (!hasSessionId(data)) {
      socket.emit('error', {
        message: 'Session access denied or authentication expired',
      });
      return;
    }
    if (!(await this.authorizeSession(socket, data.sessionId))) return;
    try {
      const turnId = await this.turns.cancel(data.sessionId);
      if (!turnId) return;
      await this.chatService.stopGeneration(data.sessionId, turnId);
      const job = await this.aiChatQueue.getJob(turnId);
      if (!job || ['failed', 'completed'].includes(await job.getState())) {
        await this.turns.release(data.sessionId, turnId);
      }
      if (
        job &&
        ['waiting', 'delayed', 'paused'].includes(await job.getState())
      ) {
        try {
          await job.remove();
          await this.turns.release(data.sessionId, turnId);
        } catch {
          // A worker may have claimed the job; it will observe cancellation.
        }
      }
      if (this.generatingMap.get(data.sessionId) === turnId)
        this.generatingMap.delete(data.sessionId);
      this.server.to(`session-${data.sessionId}`).emit('generation_stopped', {
        sessionId: data.sessionId,
        turnId,
      });
    } catch {
      socket.emit('error', {
        code: 'CHAT_QUEUE_UNAVAILABLE',
        message:
          'Không thể xác nhận hủy lượt chat. Hãy kiểm tra lịch sử trước khi gửi lại.',
      });
    }
  }
}
