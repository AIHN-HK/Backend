import { Injectable, NotFoundException } from '@nestjs/common';
import type { Result } from '@prisma/client';
import { ResultRepository } from './result.repository';
import { rankScores, ScoreItem } from '../assessment';
import { RiasecScore } from '../assessment';
import { RedisService } from 'src/core/redis/redis.service';
@Injectable()
export class ResultService {
  constructor(
    private readonly resultRepository: ResultRepository,
    private readonly redisService: RedisService,
  ) {}

  async getAnalyzeResultsByAttemptId(attemptId: number, userId: number) {
    const result = await this.getOwnedResult(attemptId, userId);
    const topCode = result.topCode;
    const score = this.buildScores(result);
    const scores = score.reduce((acc, cur) => {
      acc[cur.type] = Number(cur.score) || 0;
      return acc;
    }, {} as RiasecScore);

    const pinned = result.attempt.questionSet;
    const snapshot =
      pinned == null
        ? (
            await this.resultRepository.getSnapshotByAttemptId(
              attemptId,
              userId,
            )
          )?.snapshot
        : undefined;
    const questions =
      pinned ??
      (snapshot && typeof snapshot === 'object' && 'questions' in snapshot
        ? snapshot.questions
        : undefined);
    const analyzeResult = await this.resultRepository.findAnalyzeResult(
      topCode,
      scores,
      questions,
    );
    if (!analyzeResult) {
      throw new Error(`Analyze results not found for the top code`);
    }
    if (!result.attempt.finishAt) throw new Error('Attempt unfinished');
    return {
      analyzeResult,
      finishAt: result.attempt.finishAt.toISOString(),
    };
  }
  async Getsnapshot(attemptId: number, userId: number) {
    const snapshot = await this.resultRepository.getSnapshotByAttemptId(
      attemptId,
      userId,
    );
    if (!snapshot) throw new NotFoundException('Không tìm thấy kết quả.');
    return snapshot;
  }

  async getResultRanking(attemptId: number, userId: number) {
    const result = await this.getOwnedResult(attemptId, userId);
    const score = this.buildScores(result);
    const ranked = rankScores(
      score,
      result.attempt.priorityOrder ?? result.topCode,
    );
    const top3 = ranked.slice(0, 3).map((i) => i.type);
    const scores = score.reduce((acc, cur) => {
      acc[cur.type] = cur.score;
      return acc;
    }, {} as RiasecScore);
    const attemptNumber =
      result.attempt.finishAt &&
      typeof this.resultRepository.countCompletedUpTo === 'function'
        ? await this.resultRepository.countCompletedUpTo(
            userId,
            result.attempt.finishAt,
            attemptId,
          )
        : undefined;
    return {
      attemptId,
      ...(attemptNumber ? { attemptNumber } : {}),
      ranked,
      scores,
      top3,
      top_code: result.topCode,
    };
  }
  async getAnalyzeResultsByTopCode(topCode: string) {
    return this.redisService.getOrSet(
      `topcode:${topCode}`,
      86400, // 24 giờ
      async () => {
        const result = await this.resultRepository.findAnalyzeCode(topCode);
        if (!result)
          throw new NotFoundException(
            'Analyze results not found for the top code',
          );
        return result;
      },
    );
  }

  private async getOwnedResult(attemptId: number, userId: number) {
    const result = await this.resultRepository.findByAttemptId(
      attemptId,
      userId,
    );
    if (!result) throw new NotFoundException('Không tìm thấy kết quả.');
    return result;
  }

  private buildScores(
    result: Pick<
      Result,
      'scoreR' | 'scoreI' | 'scoreA' | 'scoreS' | 'scoreE' | 'scoreC'
    >,
  ): ScoreItem[] {
    return [
      { type: 'R', score: result.scoreR },
      { type: 'I', score: result.scoreI },
      { type: 'A', score: result.scoreA },
      { type: 'S', score: result.scoreS },
      { type: 'E', score: result.scoreE },
      { type: 'C', score: result.scoreC },
    ];
  }
}
