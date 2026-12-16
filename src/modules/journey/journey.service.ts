import { ForbiddenException, Injectable } from '@nestjs/common';
import { AttemptRepository } from '../attempt';
import { JourneyClient, JourneyRequest } from './journey.client';

export const ASSESSMENT_REQUIRED = {
  code: 'ASSESSMENT_REQUIRED',
  message: 'Làm trắc nghiệm Holland trước để mở Hành trình và Trò chuyện.',
};

/** Journey page and chat history: open only after the student's assessment is complete. */
@Injectable()
export class JourneyService {
  constructor(
    private readonly client: JourneyClient,
    private readonly attempts: AttemptRepository,
  ) {}

  async forStudent<T = unknown>(userId: number, req: JourneyRequest = {}) {
    if (!(await this.attempts.latestCompleted(userId)))
      throw new ForbiddenException(ASSESSMENT_REQUIRED);
    return this.client.request<T>(userId, req);
  }
}
