import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service';
import { Prisma } from '@prisma/client';

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.UserCreateInput) {
    return this.prisma.user.create({ data });
  }

  async findById(id: number) {
    return this.prisma.user.findUnique({
      where: { id: id },
    });
  }
  async updatePassword(id: number, hashedPassword: string) {
    return this.prisma.user.update({
      where: { id },
      data: { password: hashedPassword },
      select: {
        id: true,
        email: true,
        fullname: true,
        role: true,
        address: true,
        gender: true,
        class: true,
      },
    });
  }
  async findByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
    });
  }

  async update(id: number, data: Prisma.UserUpdateInput) {
    return this.prisma.user.update({
      where: { id },
      data,
    });
  }

  async delete(id: number) {
    return this.prisma.user.delete({
      where: { id },
    });
  }

  async deleteAccountData(userId: number) {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true },
      });
      if (!user) return null;

      const attempts = await tx.attempt.findMany({
        where: { userId },
        select: { id: true },
      });
      const attemptIds = attempts.map((attempt) => attempt.id);

      await tx.refreshToken.deleteMany({ where: { userId } });
      await tx.otp.deleteMany({ where: { email: user.email } });
      await tx.chatSession.deleteMany({ where: { userId } });
      await tx.recommendationRun.deleteMany({ where: { userId } });
      await tx.careerGoal.deleteMany({ where: { userId } });
      await tx.careerProfile.deleteMany({ where: { userId } });
      await tx.guestAssessmentClaim.deleteMany({ where: { userId } });
      if (attemptIds.length) {
        await tx.answer.deleteMany({
          where: { attemptId: { in: attemptIds } },
        });
        await tx.result.deleteMany({
          where: { attemptId: { in: attemptIds } },
        });
        await tx.snapShot.deleteMany({
          where: { attemptId: { in: attemptIds } },
        });
        await tx.attempt.deleteMany({ where: { id: { in: attemptIds } } });
      }
      await tx.user.delete({ where: { id: userId } });
      return { deleted: true, attemptsRemoved: attemptIds.length };
    });
  }
}
