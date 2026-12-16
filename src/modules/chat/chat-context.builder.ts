import { ForbiddenException, Injectable } from '@nestjs/common';
import { AttemptRepository } from '../attempt';
import { SCORE_SCALE } from '../assessment';
import { ResultService } from '../result';
import { ChatContext } from './chat.contracts';

/** What AI-Service needs each turn: the student's (single) Holland result. */
@Injectable()
export class ChatContextBuilder {
  constructor(
    private readonly attempts: AttemptRepository,
    private readonly results: ResultService,
  ) {}
  async build(userId: number): Promise<ChatContext> {
    const attempt = await this.attempts.latestCompleted(userId);
    if (!attempt)
      throw new ForbiddenException({
        code: 'ASSESSMENT_REQUIRED',
        message: 'Làm trắc nghiệm Holland trước khi trò chuyện.',
      });
    const { ranked, scores, top3, top_code } =
      await this.results.getResultRanking(attempt.id, userId);
    return {
      profile_json: {},
      test_json: { ranked, scores, top3, top_code, max_score: SCORE_SCALE },
    };
  }
}
