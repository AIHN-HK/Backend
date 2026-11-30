import { Inject, Injectable, Optional } from '@nestjs/common';
import { ChatSession } from '@prisma/client';
import { CareerProgressService } from '../career';
import { ResultService } from '../result';
import { ChatRepository } from './chat.repository';
import { ChatContext, ChatProfile } from './chat.contracts';

@Injectable()
export class ChatContextBuilder {
  constructor(
    @Inject(ChatRepository)
    private readonly repository: Pick<ChatRepository, 'pendingHistory'>,
    private readonly results: ResultService,
    @Optional() private readonly careers?: CareerProgressService,
  ) {}
  async build(
    session: Pick<ChatSession, 'userId' | 'attemptId'>,
  ): Promise<ChatContext> {
    const { ranked, scores, top3, top_code } =
      await this.results.getResultRanking(session.attemptId, session.userId);
    const profile_json: ChatProfile = {};

    if (this.careers)
      profile_json.career_context = await this.careers.advisorContext(
        session.userId,
      );
    return { profile_json, test_json: { ranked, scores, top3, top_code } };
  }
  async pendingHistory(sessionId: number) {
    const history = await this.repository.pendingHistory(sessionId);
    if (
      history.length > 200 ||
      history.reduce((size, message) => size + message.content.length, 0) >
        100000
    )
      throw new Error(
        'Pending chat history exceeded its limit; start a new session.',
      );
    return history;
  }
}
