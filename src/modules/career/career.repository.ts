import { localizedCareerFilters } from './career-localization';
import {
  ConflictException,
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/database/prisma.service';
import { recordAdminAudit } from '../audit';
import {
  CareerProfileInput,
  CreateCareerInput,
  PatchCareerInput,
} from './career.dto';
import { randomUUID } from 'node:crypto';
import { shapeSimilarity, vector } from './domain/scoring';

export const careerInclude = {
  skills: { include: { skill: true }, orderBy: { skillId: 'asc' as const } },
};

export function validateCareerSource(
  kind: string,
  url: string | null | undefined,
  version: string,
) {
  if (kind === 'external' && !url)
    throw new BadRequestException(
      'Nghề tham khảo cần có đường dẫn nguồn HTTPS.',
    );
  if (
    kind === 'external' &&
    version.startsWith('O*NET') &&
    !url?.startsWith('https://www.onetonline.org/link/summary/')
  )
    throw new BadRequestException(
      'Nghề O*NET cần đường dẫn hồ sơ nghề trên O*NET.',
    );
}

export function validateCareerVector(value: unknown) {
  const riasec = vector(value, 7);
  if (!riasec || shapeSimilarity(riasec, riasec) === null)
    throw new BadRequestException(
      'Điểm RIASEC phải phân biệt được các nhóm sở thích.',
    );
}
@Injectable()
export class CareerRepository {
  constructor(private readonly db: PrismaService) {}
  private async checkSkills(
    tx: Prisma.TransactionClient,
    skills: CreateCareerInput['skills'],
  ) {
    const ids = skills.map(({ skillId }) => skillId);
    const count = await tx.skill.count({ where: { id: { in: ids } } });
    if (count !== ids.length)
      throw new BadRequestException('Kỹ năng không tồn tại hoặc bị trùng.');
  }
  createCareer(
    input: CreateCareerInput,
    actor: number,
    id: string = randomUUID(),
  ) {
    return this.db.$transaction(async (tx) => {
      const { skills, ...content } = input;
      await this.checkSkills(tx, skills);
      const after = await tx.career.create({
        data: {
          ...content,
          id,
          active: false,
          riasec: { ...content.riasec },
          skills: { create: skills },
        },
        include: careerInclude,
      });
      await recordAdminAudit(
        tx,
        actor,
        'Career',
        'created',
        after.id,
        null,
        after,
      );
      return after;
    });
  }
  updateCareer(id: string, input: PatchCareerInput, actor: number) {
    return this.db.$transaction(async (tx) => {
      const before = await tx.career.findUnique({
        where: { id },
        include: careerInclude,
      });
      if (!before) throw new NotFoundException('Career not found');
      const { skills, revision, active, ...content } = input;
      const conflict = 'Career changed; reload before saving';
      if (before.revision !== revision) throw new ConflictException(conflict);
      validateCareerSource(
        content.sourceKind ?? before.sourceKind,
        content.sourceUrl === undefined ? before.sourceUrl : content.sourceUrl,
        content.sourceVersion ?? before.sourceVersion,
      );
      if (active ?? before.active)
        validateCareerVector(content.riasec ?? before.riasec);
      if (skills) await this.checkSkills(tx, skills);
      const editing =
        skills !== undefined ||
        Object.values(content).some((value) => value !== undefined);
      if (!editing && active === undefined)
        throw new BadRequestException('Chưa có nội dung thay đổi.');
      const changed = await tx.career.updateMany({
        where: { id, revision },
        data: {
          ...content,
          active,
          riasec: content.riasec ? { ...content.riasec } : undefined,
          revision: { increment: 1 },
        },
      });
      if (changed.count !== 1) throw new ConflictException(conflict);
      if (skills) {
        await tx.careerSkill.deleteMany({ where: { careerId: id } });
        if (skills.length)
          await tx.careerSkill.createMany({
            data: skills.map((skill) => ({ ...skill, careerId: id })),
          });
      }
      const after = await tx.career.findUniqueOrThrow({
        where: { id },
        include: careerInclude,
      });
      const action = editing ? 'updated' : active ? 'published' : 'archived';
      await recordAdminAudit(tx, actor, 'Career', action, id, before, after);
      return after;
    });
  }
  async list(q: string, page: number, limit: number, all = false) {
    const where: Prisma.CareerWhereInput = {
      ...(!all ? { active: true } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              { id: { contains: q } },
              ...(!all ? localizedCareerFilters(q) : []),
            ],
          }
        : {}),
    };
    return this.db.$transaction(
      async (tx) => {
        const [items, total] = await Promise.all([
          tx.career.findMany({
            where,
            orderBy: { id: 'asc' },
            skip: (page - 1) * limit,
            take: limit,
            include: careerInclude,
          }),
          tx.career.count({ where }),
        ]);
        return { items, total, page, limit };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
  skills() {
    return this.db.skill.findMany({ orderBy: { name: 'asc' } });
  }
  career(id: string, all = false) {
    return this.db.career.findFirst({
      where: { id, ...(!all ? { active: true } : {}) },
      include: careerInclude,
    });
  }
  published(all = false) {
    return this.db.career.findMany({
      where: all ? {} : { active: true },
      orderBy: { id: 'asc' },
      include: careerInclude,
    });
  }
  profile(userId: number) {
    return this.db.careerProfile.findUnique({ where: { userId } });
  }
  async saveProfile(userId: number, input: CareerProfileInput) {
    return this.db.$transaction(async (tx) => {
      const target = input.targetCareerId
        ? await tx.career.findFirst({
            where: { id: input.targetCareerId, active: true },
          })
        : null;
      if (input.targetCareerId && !target) {
        const saved = await tx.careerProfile.findUnique({
          where: { userId },
          select: { targetCareerId: true },
        });
        if (saved?.targetCareerId !== input.targetCareerId)
          throw new NotFoundException('Career target unavailable');
      }
      const data = {
        skills: input.skills as unknown as Prisma.InputJsonValue,
        interests: input.interests ? { ...input.interests } : Prisma.DbNull,
        targetCareerId: input.targetCareerId ?? null,
      };
      if (input.revision === 0) {
        try {
          return await tx.careerProfile.create({ data: { userId, ...data } });
        } catch (error) {
          if (error.code === 'P2002')
            throw new ConflictException(
              'Profile changed; reload before saving',
            );
          throw error;
        }
      }
      const updated = await tx.careerProfile.updateMany({
        where: { userId, revision: input.revision },
        data: { ...data, revision: { increment: 1 } },
      });
      if (updated.count !== 1)
        throw new ConflictException('Profile changed; reload before saving');
      return tx.careerProfile.findUniqueOrThrow({ where: { userId } });
    });
  }
  attempt(userId: number, id: number) {
    return this.db.attempt.findFirst({
      where: { userId, id, finishAt: { not: null }, result: { isNot: null } },
      include: { result: true, snapshots: true },
    });
  }
  async attemptNumber(userId: number, attemptId: number) {
    const attempt = await this.db.attempt.findFirst({
      where: {
        userId,
        id: attemptId,
        finishAt: { not: null },
        result: { isNot: null },
      },
      select: { id: true, finishAt: true },
    });
    if (!attempt?.finishAt) return null;
    return this.db.attempt.count({
      where: {
        userId,
        finishAt: { not: null },
        result: { isNot: null },
        OR: [
          { finishAt: { lt: attempt.finishAt } },
          { finishAt: attempt.finishAt, id: { lte: attempt.id } },
        ],
      },
    });
  }
  createRun(data: Prisma.RecommendationRunUncheckedCreateInput) {
    return this.db.recommendationRun.create({ data });
  }
  latestRun(userId: number) {
    return this.db.recommendationRun.findFirst({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  }
  run(userId: number, id: string) {
    return this.db.recommendationRun.findFirst({ where: { id, userId } });
  }
  async updateImage(
    id: string,
    revision: number,
    image: { imageKey: string | null; imageAlt: string | null },
    actorId: number,
  ) {
    return this.db.$transaction(async (tx) => {
      const before = await tx.career.findUnique({ where: { id } });
      if (!before) throw new NotFoundException('Career not found');
      const changed = await tx.career.updateMany({
        where: { id, revision },
        data: { ...image, revision: { increment: 1 } },
      });
      if (changed.count !== 1)
        throw new ConflictException('Career changed; reload before saving');
      const after = await tx.career.findUniqueOrThrow({
        where: { id },
        include: careerInclude,
      });
      await recordAdminAudit(
        tx,
        actorId,
        'Career',
        image.imageKey ? 'image_saved' : 'image_removed',
        id,
        before,
        after,
      );
      return { before, after };
    });
  }
}
