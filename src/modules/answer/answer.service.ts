import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Prisma, type Question } from '@prisma/client';
import { SubmitAnswerDto } from './dto/create_answer.dto';
import { AnswerRepository } from './answer.repository';
import { AttemptRepository } from '../attempt';
import {
  RIASEC_KEYS,
  rankScores,
  SCORE_SCALE,
  ScoreCalculatorService,
} from '../assessment';
import type { RiasecCode } from '../assessment';
import { PriorityRepository } from '../priority';
import { AnswerSubmitLockService } from './answer-submit-lock.service';

@Injectable()
export class AnswerService {
  constructor(
    private readonly answerRepository: AnswerRepository,
    private readonly attemptRepository: AttemptRepository,
    private readonly scoreCalculatorService: ScoreCalculatorService,
    private readonly priorityRepository: PriorityRepository,
    private readonly answerSubmitLockService: AnswerSubmitLockService,
  ) {}

  async findTopCode(
    scores: Record<RiasecCode, number>,
    count: number,
    priorityOrder?: string,
  ) {
    const order =
      priorityOrder ??
      (await this.priorityRepository.getPriorities())
        .sort((a, b) => a.priority - b.priority)
        .map(({ type }) => type)
        .join('');
    return rankScores(
      RIASEC_KEYS.map((type) => ({ type, score: scores[type] })),
      order,
    )
      .slice(0, count)
      .map((p) => p.type)
      .join('');
  }

  async submitAnswers(dto: SubmitAnswerDto, userId: number) {
    return this.answerSubmitLockService.withAttemptLock(dto.attemptId, () =>
      this.submit(dto, userId),
    );
  }

  private async submit(dto: SubmitAnswerDto, userId: number) {
    const attempt = await this.attemptRepository.findByIdAndUser(
      dto.attemptId,
      userId,
    );
    if (!attempt) throw new ForbiddenException('Access denied');
    if (attempt.finishAt) {
      throw new ConflictException({
        code: 'ATTEMPT_COMPLETED',
        message: 'Attempt already completed. Read its result before retrying.',
      });
    }
    if (
      !attempt.totalQuestions ||
      attempt.totalQuestions !== dto.answers.length
    ) {
      throw new BadRequestException('Invalid answer length');
    }
    const ids = dto.answers.map((answer) => answer.questionId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Duplicate question IDs');
    }
    if (
      dto.answers.some(
        (answer) =>
          answer.value !== null &&
          !(
            Number.isInteger(answer.value) &&
            answer.value >= 0 &&
            answer.value <= 4
          ),
      )
    ) {
      throw new BadRequestException('value must be 0–4 or null');
    }
    if (
      !Array.isArray(attempt.questionSet) ||
      attempt.questionSet.length !== attempt.totalQuestions
    )
      throw new ConflictException('Không còn bộ câu hỏi của lần làm này.');
    const questions = attempt.questionSet as Pick<
      Question,
      'id' | 'type' | 'content' | 'dimension'
    >[];
    const byId = new Map(questions.map((question) => [question.id, question]));
    if (ids.some((id) => !byId.has(id)))
      throw new BadRequestException('Invalid question IDs');
    if (dto.answers.every((answer) => answer.value === null)) {
      throw new BadRequestException({
        code: 'ALL_ANSWERS_UNKNOWN',
        message: 'At least one answer must be other than "Không rõ".',
      });
    }
    const { score, answered } = this.scoreCalculatorService.calculateScores(
      dto.answers.map((answer) => ({
        type: byId.get(answer.questionId).type as RiasecCode,
        value: answer.value,
      })),
    );
    const topCode = await this.findTopCode(score, 3, attempt.priorityOrder);
    const result = {
      scoreR: score.R,
      scoreI: score.I,
      scoreA: score.A,
      scoreS: score.S,
      scoreE: score.E,
      scoreC: score.C,
      topCode,
    };
    const snapshotQuestions = dto.answers.map((answer) => ({
      ...byId.get(answer.questionId),
      answerValue: answer.value,
    }));
    await this.answerRepository.submitAnswerTransaction({
      attemptId: dto.attemptId,
      userId,
      answers: dto.answers.map((answer) => ({
        attemptId: dto.attemptId,
        questionId: answer.questionId,
        answerValue: answer.value,
      })),
      resultData: { ...result, attempt: { connect: { id: dto.attemptId } } },
      snapshot: {
        scale: 'likert5',
        maxScore: SCORE_SCALE,
        result,
        answered,
        questions: snapshotQuestions,
        priorityOrder: attempt.priorityOrder ?? null,
      } as unknown as Prisma.InputJsonValue,
      completedAt: new Date(),
    });
    return { attemptId: dto.attemptId, score, maxScore: SCORE_SCALE, topCode };
  }
}
