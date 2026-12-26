import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/core/database/prisma.service';
import { ASSESSMENT_ALREADY_COMPLETED } from '../assessment';

@Injectable()
export class AnswerRepository {
  constructor(private readonly prisma: PrismaService) {}

  async submitAnswerTransaction(data: {
    attemptId: number;
    userId: number;
    answers: Omit<Prisma.AnswerCreateManyInput, 'attemptId'>[];
    resultData: Omit<Prisma.ResultUncheckedCreateInput, 'attemptId'>;
    completedAt: Date;
    snapshot: Prisma.InputJsonValue;
  }) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // One completed assessment per student (two drafts in two tabs).
          const completed = await tx.attempt.count({
            where: {
              userId: data.userId,
              finishAt: { not: null },
              id: { not: data.attemptId },
            },
          });
          if (completed > 0)
            throw new ConflictException(ASSESSMENT_ALREADY_COMPLETED);
          const claimed = await tx.attempt.updateMany({
            where: { id: data.attemptId, userId: data.userId, finishAt: null },
            data: { finishAt: data.completedAt },
          });
          if (claimed.count !== 1) {
            throw new ConflictException({
              code: 'ATTEMPT_COMPLETED',
              message: 'Attempt already completed or no longer available.',
            });
          }
          await tx.answer.createMany({
            data: data.answers.map((answer) => ({
              ...answer,
              attemptId: data.attemptId,
            })),
          });

          await tx.result.create({
            data: { ...data.resultData, attemptId: data.attemptId },
          });

          await tx.snapShot.create({
            data: { attemptId: data.attemptId, snapshot: data.snapshot },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2034')
        throw new ConflictException({
          code: 'ATTEMPT_WRITE_CONFLICT',
          message:
            'Concurrent write conflict. Retry the assessment submission.',
        });
      throw error;
    }
  }
}
