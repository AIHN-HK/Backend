import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/core/database/prisma.service';

@Injectable()
export class AttemptRepository {
  constructor(private readonly prismaService: PrismaService) {}
  async markFinish(attemptId: number, data: { completedAt: Date }) {
    return this.prismaService.attempt.update({
      where: { id: attemptId },
      data: {
        finishAt: data.completedAt,
      },
    });
  }
  async findByIdAndUser(attemptId: number, userId: number) {
    return this.prismaService.attempt.findFirst({
      where: {
        id: attemptId,
        userId: userId,
      },
      select: {
        id: true,
        finishAt: true,
        totalQuestions: true,
        questionSet: true,
        priorityOrder: true,
      },
    });
  }
  /** The student's completed assessment (one per student; latest if legacy data has more). */
  latestCompleted(userId: number) {
    return this.prismaService.attempt.findFirst({
      where: { userId, finishAt: { not: null }, result: { isNot: null } },
      orderBy: [{ finishAt: 'desc' }, { id: 'desc' }],
      select: { id: true, finishAt: true },
    });
  }
  async findById(attemptId: number) {
    return this.prismaService.attempt.findUnique({
      where: { id: attemptId },
    });
  }
  async countAnswers(attemptId: number) {
    return this.prismaService.answer.count({
      where: { attemptId: attemptId },
    });
  }
  async FindAnswerwithQuestion(attemptId: number) {
    return this.prismaService.attempt.findUnique({
      where: { id: attemptId },
      include: {
        answers: {
          include: {
            question: true,
          },
        },
      },
    });
  }
  async countCompletedUpTo(userId: number, finishAt: Date, attemptId: number) {
    return this.prismaService.attempt.count({
      where: {
        userId,
        finishAt: { not: null },
        result: { isNot: null },
        OR: [
          { finishAt: { lt: finishAt } },
          { finishAt, id: { lte: attemptId } },
        ],
      },
    });
  }
  async getAttemptHistory(
    userId: number,
    limit: number,
    cursorFinishedAt?: Date,
    cursorId?: number,
  ) {
    return this.prismaService.attempt.findMany({
      where: {
        userId,
        finishAt: { not: null },
        result: { isNot: null },
        ...(cursorFinishedAt &&
          cursorId && {
            OR: [
              { finishAt: { lt: cursorFinishedAt } },
              {
                finishAt: cursorFinishedAt,
                id: { lt: cursorId },
              },
            ],
          }),
      },
      orderBy: [{ finishAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      select: {
        id: true,
        createdAt: true,
        finishAt: true,
        result: true,
        snapshots: { select: { snapshot: true } },
      },
    });
  }
}
