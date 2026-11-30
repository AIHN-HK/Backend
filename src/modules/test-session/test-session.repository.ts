import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/core/database/prisma.service';
import { assertReadyQuestionBank } from '../assessment';
import { recordAdminAudit } from '../audit';

@Injectable()
export class SessionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(id: number) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const questions = await tx.question.findMany({
            where: { retiredAt: null },
            orderBy: { id: 'asc' },
            select: { id: true, content: true, type: true, dimension: true },
          });
          const priorities = await tx.priority.findMany({
            select: { type: true, priority: true },
            orderBy: { priority: 'asc' },
          });
          assertReadyQuestionBank(questions, priorities);
          return tx.attempt.create({
            data: {
              totalQuestions: questions.length,
              userId: id,
              questionSet: questions,
              priorityOrder: priorities.map(({ type }) => type).join(''),
            },
            select: {
              id: true,
              userId: true,
              totalQuestions: true,
              createdAt: true,
              finishAt: true,
            },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (error.code === 'P2034')
        throw new ConflictException(
          'Bộ đề vừa thay đổi. Hãy thử bắt đầu bài test lại.',
        );
      throw error;
    }
  }

  async findById(id: number) {
    return this.prisma.attempt.findUnique({
      where: { id },
    });
  }

  async removeDraft(id: number, userId: number) {
    await this.prisma.attempt.deleteMany({
      where: { id, userId, finishAt: null, result: null },
    });
  }

  async remove(id: number, actorId: number) {
    return this.prisma.$transaction(async (tx) => {
      const attempt = await tx.attempt.delete({
        where: { id },
        select: { id: true, finishAt: true },
      });
      await recordAdminAudit(
        tx,
        actorId,
        'Attempt',
        'deleted',
        String(id),
        attempt,
        null,
      );
    });
  }
}
