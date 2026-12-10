import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/database/prisma.service';
import { recordAdminAudit } from '../audit';
import { AdminPageInput, AdminPriorityInput } from './admin.contracts';
import type { AdminAttemptsQueryDto } from './admin.dto';
const studentSelect = {
  id: true,
  fullname: true,
  email: true,
  class: true,
  phone: true,
  address: true,
  gender: true,
  yob: true,
  createdAt: true,
} satisfies Prisma.UserSelect;
const resultSelect = {
  topCode: true,
  scoreR: true,
  scoreI: true,
  scoreA: true,
  scoreS: true,
  scoreE: true,
  scoreC: true,
} satisfies Prisma.ResultSelect;
const attemptSelect = {
  id: true,
  createdAt: true,
  finishAt: true,
  totalQuestions: true,
  user: { select: { id: true, fullname: true, email: true } },
  result: { select: resultSelect },
  _count: { select: { answers: true } },
} satisfies Prisma.AttemptSelect;

function attemptView({
  createdAt,
  ...row
}: Prisma.AttemptGetPayload<{ select: typeof attemptSelect }>) {
  return { ...row, startedAt: createdAt };
}

@Injectable()
export class AdminRepository {
  constructor(private readonly prisma: PrismaService) {}
  async overview(hideDemo: boolean) {
    const completed: Prisma.AttemptWhereInput = {
      finishAt: { not: null },
      user: { role: 'USER' },
      result: { isNot: null },
    };
    const [students, completedTests, chatSessions, questions, recentAttempts] =
      await Promise.all([
        this.prisma.user.count({ where: { role: 'USER' } }),
        this.prisma.attempt.count({ where: completed }),
        this.prisma.chatSession.count({ where: { user: { role: 'USER' } } }),
        this.prisma.question.count({ where: { retiredAt: null } }),
        this.prisma.attempt.findMany({
          where: hideDemo
            ? {
                ...completed,
                user: {
                  role: 'USER',
                  NOT: { fullname: { contains: '[DEMO]' } },
                },
              }
            : completed,
          take: 5,
          orderBy: [{ finishAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            finishAt: true,
            result: { select: resultSelect },
            user: { select: { id: true, fullname: true } },
          },
        }),
      ]);
    return {
      counts: { students, completedTests, chatSessions, questions },
      recentAttempts,
    };
  }
  async students({ q, page, limit }: AdminPageInput) {
    const where: Prisma.UserWhereInput = {
      role: 'USER',
      ...(q
        ? {
            OR: [
              { fullname: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction(async (tx) =>
      Promise.all([
        tx.user.findMany({
          where,
          select: studentSelect,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        }),
        tx.user.count({ where }),
      ]),
    );
    return { items, total, page, limit };
  }
  topcodes() {
    return this.prisma.topCode.findMany({ orderBy: { id: 'asc' } });
  }
  findStudent(id: number) {
    return this.prisma.user.findFirst({
      where: { id, role: 'USER' },
      select: studentSelect,
    });
  }
  async studentAttempts(id: number, { page, limit }: AdminPageInput) {
    const where = {
      userId: id,
      finishAt: { not: null },
      result: { isNot: null },
    };
    const [items, total] = await this.prisma.$transaction(async (tx) =>
      Promise.all([
        tx.attempt.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: [{ finishAt: 'desc' }, { id: 'desc' }],
          select: {
            id: true,
            finishAt: true,
            totalQuestions: true,
            result: { select: resultSelect },
          },
        }),
        tx.attempt.count({ where }),
      ]),
    );
    return { items, total, page, limit };
  }
  async attempts({
    q,
    page,
    limit,
    status,
    topCode,
    hideDemo,
  }: AdminAttemptsQueryDto) {
    const where: Prisma.AttemptWhereInput = {
      ...(status === 'completed' && { finishAt: { not: null } }),
      ...(status === 'in_progress' && { finishAt: null }),
      ...(topCode && { result: { is: { topCode: { startsWith: topCode } } } }),
      ...(q && {
        user: {
          is: {
            OR: [
              { fullname: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
            ],
          },
        },
      }),
      ...(hideDemo && {
        OR: [
          { user: { is: null } },
          {
            user: {
              is: {
                NOT: { fullname: { contains: '[DEMO]', mode: 'insensitive' } },
              },
            },
          },
        ],
      }),
    };
    const [rows, total] = await this.prisma.$transaction(
      (tx) =>
        Promise.all([
          tx.attempt.findMany({
            where,
            select: attemptSelect,
            skip: (page - 1) * limit,
            take: limit,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          }),
          tx.attempt.count({ where }),
        ]),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return { items: rows.map(attemptView), page, limit, total };
  }
  async findAttempt(id: number) {
    const row = await this.prisma.attempt.findUnique({
      where: { id },
      select: attemptSelect,
    });
    return row ? attemptView(row) : null;
  }
  async questions() {
    const [items, activeAttempts] = await Promise.all([
      this.prisma.question.findMany({
        where: { retiredAt: null },
        orderBy: { id: 'asc' },
        select: {
          id: true,
          content: true,
          type: true,
          dimension: true,
          _count: { select: { answers: true } },
        },
      }),
      this.prisma.attempt.count({ where: { finishAt: null } }),
    ]);
    return { items, activeAttempts };
  }
  // Owns all six updates and audit in one Serializable transaction.
  reorderPriorities(
    priorities: readonly AdminPriorityInput[],
    actorId?: number,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const rows = await tx.priority.findMany();
        if (
          rows.length !== 6 ||
          new Set(rows.map((p) => p.type)).size !== 6 ||
          priorities.some((p) => !rows.some((row) => row.type === p.type))
        ) {
          throw new ConflictException(
            'Bảng độ ưu tiên chưa có đủ 6 nhóm hợp lệ.',
          );
        }
        const updated = await Promise.all(
          priorities.map((p) => {
            const row = rows.find((row) => row.type === p.type);
            if (!row)
              throw new ConflictException(
                'Bảng độ ưu tiên chưa có đủ 6 nhóm hợp lệ.',
              );
            return tx.priority.update({
              where: { id: row.id },
              data: { priority: p.priority },
            });
          }),
        );
        await recordAdminAudit(
          tx,
          actorId,
          'Priority',
          'reordered',
          'all',
          rows,
          updated,
        );
        return updated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
}
