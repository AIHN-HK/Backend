import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/core/database/prisma.service';
import { CreateResultDto, CreateSnapshotDto } from './dto/create_result.dto';
import { Prisma } from '@prisma/client';
import { analyzeRiasec, RiasecCode, RiasecScore } from '../assessment';
@Injectable()
export class ResultRepository {
  constructor(private readonly prisma: PrismaService) {}
  async createResult(data: CreateResultDto) {
    return this.prisma.result.create({
      data: {
        attemptId: data.attemptId,
        scoreR: data.scores.R,
        scoreI: data.scores.I,
        scoreA: data.scores.A,
        scoreS: data.scores.S,
        scoreE: data.scores.E,
        scoreC: data.scores.C,
        topCode: data.topCode,
      },
    });
  }
  async findByAllAttemptId(attemptIds: number[]) {
    return this.prisma.result.findMany({
      where: {
        attemptId: { in: attemptIds },
      },
      include: {
        attempt: true,
      },
    });
  }
  async findByAttemptId(attemptId: number, userId: number) {
    return this.prisma.result.findUnique({
      where: {
        attemptId,
        attempt: { userId },
      },
      include: {
        attempt: true,
      },
    });
  }
  async countCompletedUpTo(userId: number, finishAt: Date, attemptId: number) {
    return this.prisma.attempt.count({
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
  async snapshot(data: CreateSnapshotDto) {
    return this.prisma.snapShot.create({
      data: {
        attemptId: data.attemptId,
        snapshot: JSON.parse(
          JSON.stringify(data.snapshot),
        ) as Prisma.InputJsonValue,
      },
    });
  }

  async findAnalyzeResult(
    topCode: string,
    scores: RiasecScore,
    questions?: unknown,
  ) {
    const meta = analyzeRiasec(topCode, scores, questions);
    const select = {
      code: true,
      title: true,
      personality: true,
      strengths: true,
      weaknesses: true,
      careers: true,
      description: true,
    } as const;
    if (meta.type === 'NORMAL') {
      const rows = await this.prisma.topCode.findMany({
        where: { code: { in: meta.codes } },
        select,
      });
      const order = new Map(meta.codes.map((code, index) => [code, index]));
      return rows.sort(
        (a, b) =>
          (order.get(a.code as RiasecCode) ?? Number.MAX_SAFE_INTEGER) -
          (order.get(b.code as RiasecCode) ?? Number.MAX_SAFE_INTEGER),
      );
    }
    return this.prisma.hollandCase.findMany({
      where:
        meta.type === 'OPPOSITE'
          ? { condition: meta.condition }
          : { code: meta.condition },
      select,
    });
  }
  async findAnalyzeCode(topCode: string) {
    const analyzeResults = await this.prisma.topCode.findUnique({
      where: {
        code: topCode,
      },
      select: {
        code: true,
        title: true,
        personality: true,
        strengths: true,
        weaknesses: true,
        careers: true,
        description: true,
      },
    });
    return analyzeResults;
  }
  async getSnapshotByAttemptId(attemptId: number, userId: number) {
    return this.prisma.snapShot.findUnique({
      where: {
        attemptId,
        attempt: { userId },
      },
    });
  }
  async findAnalyzeCodes(codes: string[]) {
    return this.prisma.topCode.findMany({
      where: { code: { in: codes } },
      select: {
        code: true, // 👈 bắt buộc — dùng làm key cho Map lookup
        title: true,
        personality: true,
        strengths: true,
        weaknesses: true,
        careers: true,
        description: true,
      },
    });
  }
}
