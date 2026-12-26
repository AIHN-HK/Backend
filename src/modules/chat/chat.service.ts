import {
  ForbiddenException,
  ServiceUnavailableException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JourneyService } from '../journey';
import { AiService } from './ai.service';
import { AiStreamOutcome, ChatTurnInput } from './chat.contracts';
import { ChatRepository } from './chat.repository';
import { ChatContextBuilder } from './chat-context.builder';

/** Message as the current Frontend reads it (`advisor.api.ts`). */
export interface LegacyChatMessage {
  id: number;
  sessionId: number;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}
interface StoredMessage {
  role?: unknown;
  content?: unknown;
  created_at?: unknown;
}
const LEGACY_HISTORY_LIMIT = 200;

@Injectable()
export class ChatService {
  constructor(
    private readonly repository: ChatRepository,
    private readonly aiService: AiService,
    private readonly context: ChatContextBuilder,
    private readonly journey: JourneyService,
  ) {}
  openStudentSession(userId: number, socketId: string) {
    return this.repository.openStudentSession(userId, socketId);
  }
  closeSession(sessionId: number, socketId: string) {
    return this.repository.closeSession(sessionId, socketId);
  }
  async stopGeneration(sessionId: number, turnId?: string) {
    this.aiService.stopGeneration(sessionId, turnId);
  }
  /** AI-Service stores the turn (question and answer); Backend only relays tokens. */
  async handleUserMessageStream(
    input: ChatTurnInput,
  ): Promise<AiStreamOutcome> {
    const {
      sessionId,
      content,
      userId,
      turnId,
      signal,
      onToken,
      onTool,
      onEnd,
    } = input;
    await this.assertSessionOwner(sessionId, userId);
    if (signal?.aborted) return 'cancelled';
    const context = await this.context.build(userId);
    if (signal?.aborted) return 'cancelled';
    const outcome = await this.aiService.streamAsk({
      sessionId,
      userId,
      turnId,
      signal,
      message: content,
      ...context,
      onToken,
      onTool,
    });
    if (outcome === 'cancelled' || signal?.aborted) return 'cancelled';
    onEnd();
    return 'completed';
  }
  getSessionsByUser(userId: number) {
    return this.repository.getSessionsByUser(userId);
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
  /**
   * Transitional: the current Frontend reads one chat's messages here. The chat is
   * the student's whole history at AI-Service, mapped to the old shape. The new
   * page reads `/journey/messages` with paging instead.
   */
  async getLegacyMessages(
    sessionId: number,
    userId: number,
  ): Promise<LegacyChatMessage[]> {
    await this.assertSessionOwner(sessionId, userId);
    const rows = await this.journey.forStudent<StoredMessage[]>(userId, {
      path: '/messages',
      query: { limit: LEGACY_HISTORY_LIMIT },
    });
    if (!Array.isArray(rows))
      throw new ServiceUnavailableException({
        code: 'AI_UNAVAILABLE',
        message: 'AI returned invalid chat history.',
      });
    return rows
      .filter(
        (row) =>
          row &&
          (row.role === 'student' || row.role === 'agent') &&
          typeof row.content === 'string' &&
          typeof row.created_at === 'string',
      )
      .map((row, index) => ({
        id: index + 1,
        sessionId,
        role: row.role === 'student' ? 'user' : 'assistant',
        content: row.content as string,
        createdAt: toIso(row.created_at as string),
      }));
  }
}

function toIso(value: string) {
  // AI-Service may send naive UTC times; the Frontend requires an offset.
  const time = Date.parse(
    /[zZ]|[+-]\d{2}:\d{2}$/.test(value) ? value : `${value}Z`,
  );
  return Number.isFinite(time) ? new Date(time).toISOString() : value;
}
