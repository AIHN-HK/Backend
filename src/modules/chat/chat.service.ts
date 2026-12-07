import {
  ForbiddenException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiService } from './ai.service';
import {
  AiStreamOutcome,
  ChatCursor,
  ChatTurnInput,
  ChatMessageInput,
} from './chat.contracts';
import { ChatRepository } from './chat.repository';
import { ChatContextBuilder } from './chat-context.builder';
@Injectable()
export class ChatService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ChatService.name);
  private purgeTimer?: NodeJS.Timeout;

  constructor(
    private readonly repository: ChatRepository,
    private readonly aiService: AiService,
    private readonly context: ChatContextBuilder,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  async onModuleInit() {
    if (!this.configService) return;
    await this.purgeExpiredSessions().catch((error) => {
      this.logger.warn(
        `Initial chat retention purge failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return 0;
    });
    this.purgeTimer = setInterval(() => {
      void this.purgeExpiredSessions().catch((error) => {
        this.logger.warn(
          `Scheduled chat retention purge failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      });
    }, 86_400_000);
    this.purgeTimer.unref();
  }

  onModuleDestroy() {
    if (this.purgeTimer) {
      clearInterval(this.purgeTimer);
      this.purgeTimer = undefined;
    }
  }
  saveUserMessage(input: ChatMessageInput) {
    return this.repository.saveUserMessage(input);
  }
  saveQuestion(sessionId: number, content: string) {
    return this.repository.saveQuestion(sessionId, content);
  }
  createSession(socketId: string, userId: number, attemptId: number) {
    return this.repository.createSession(socketId, userId, attemptId);
  }
  createSessionChat(userId: number, attemptId: number) {
    return this.repository.createSessionChat(userId, attemptId);
  }
  closeSession(sessionId: number) {
    return this.repository.closeSession(sessionId);
  }
  async stopGeneration(sessionId: number, turnId?: string) {
    this.aiService.stopGeneration(sessionId, turnId);
  }
  async handleUserMessageStream(
    input: ChatTurnInput,
  ): Promise<AiStreamOutcome> {
    const { sessionId, content, userId, turnId, signal, onToken, onEnd } =
      input;
    const session = await this.assertSessionOwner(sessionId, userId);
    if (signal?.aborted) return 'cancelled';
    const context = await this.context.build(session);
    const existing = await this.context.pendingHistory(sessionId);
    if (
      existing.length >= 200 ||
      existing.reduce((size, message) => size + message.content.length, 0) +
        content.length >
        100000
    ) {
      throw new Error(
        'Pending chat history exceeded its limit; start a new session.',
      );
    }
    await this.repository.saveUserMessage({ sessionId, content });
    const history = await this.context.pendingHistory(sessionId);
    await this.repository.renameNewSession(sessionId, content);
    let fullAnswer = '';
    const outcome = await this.aiService.streamAsk({
      sessionId,
      turnId,
      signal,
      message: content,
      ...context,
      history,
      onToken: (token) => {
        fullAnswer += token;
        onToken(token);
      },
    });
    if (outcome === 'cancelled' || signal?.aborted) return 'cancelled';
    await this.repository.completeTurn(
      sessionId,
      fullAnswer,
      history.map((message) => message.id),
    );
    onEnd();
    return 'completed';
  }
  getSessionsChatByUser(userId: number, cursor?: ChatCursor) {
    return this.repository.getSessionsChatByUser(userId, cursor);
  }
  async assertSessionOwner(sessionId: number, userId: number) {
    if (!Number.isSafeInteger(userId) || userId <= 0)
      throw new UnauthorizedException();
    if (!Number.isSafeInteger(sessionId) || sessionId <= 0)
      throw new ForbiddenException();
    const session = await this.repository.findSession(sessionId);
    if (!session || session.userId !== userId)
      throw new ForbiddenException('Session does not belong to you');
    return session;
  }
  async getMessage(sessionId: number, userId: number, cursor?: ChatCursor) {
    await this.assertSessionOwner(sessionId, userId);
    return this.repository.getMessage(sessionId, cursor);
  }
  async deleteSession(sessionId: number, userId: number) {
    await this.assertSessionOwner(sessionId, userId);
    await this.repository.deleteSession(sessionId);
    return { deleted: true, sessionId };
  }
  async purgeExpiredSessions(daysOverride?: number): Promise<number> {
    const days =
      daysOverride ??
      this.configService?.get<number>('CHAT_RETENTION_DAYS', 180) ??
      180;
    const cutoff = new Date(Date.now() - Math.max(1, days) * 86_400_000);
    return this.repository.purgeExpiredSessions(cutoff);
  }
}
