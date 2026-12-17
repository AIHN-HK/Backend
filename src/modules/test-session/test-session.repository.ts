import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/core/database/prisma.service';
import {
  ASSESSMENT_ALREADY_COMPLETED,
  assertReadyQuestionBank,
} from '../assessment';
import { recordAdminAudit } from '../audit';

const attemptSelect = {
  id: true,
  userId: true,
  totalQuestions: true,
  createdAt: true,
  finishAt: true,
} as const;

@Injectable()
export class SessionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(id: number) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // One assessment per student: resume an open draft, refuse a second result.
          const existing = await tx.attempt.findMany({
            where: { userId: id },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            select: attemptSelect,
          });
          if (existing.some((attempt) => attempt.finishAt))
            throw new ConflictException(ASSESSMENT_ALREADY_COMPLETED);
          if (existing.length) return existing[0];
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
            select: attemptSelect,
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

  /** "Làm lại từ đầu": remove the student's assessment and chats (journey is deleted at AI-Service first). */
  async removeAllForUser(userId: number) {
    return this.prisma.$transaction(async (tx) => {
      const attempts = await tx.attempt.findMany({
        where: { userId },
        select: { id: true },
      });
      const attemptIds = attempts.map((attempt) => attempt.id);
      await tx.chatSession.deleteMany({ where: { userId } });
      await tx.recommendationRun.deleteMany({ where: { userId } });
      await tx.guestAssessmentClaim.deleteMany({ where: { userId } });
      if (attemptIds.length) {
        const where = { attemptId: { in: attemptIds } };
        await tx.answer.deleteMany({ where });
        await tx.result.deleteMany({ where });
        await tx.snapShot.deleteMany({ where });
        await tx.attempt.deleteMany({ where: { id: { in: attemptIds } } });
      }
      return { attemptsRemoved: attemptIds.length };
    });
  }
}
