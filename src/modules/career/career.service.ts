import {
  localizeSkill,
  localizedSkillName,
  matchesLocalizedCareer,
} from './career-localization';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  careerInclude,
  CareerRepository,
  validateCareerSource,
  validateCareerVector,
} from './career.repository';
import {
  CareerProfileInput,
  CareerQuery,
  CreateCareerInput,
  PatchCareerInput,
} from './career.dto';
import {
  algorithmVersion,
  codes,
  normalizeSnapshot,
  rankHollandCareers,
  ScoringCareer,
  ScoringProfile,
  Vector,
  vector,
} from './domain/scoring';

export function profileData(
  value: { skills: unknown; interests: unknown } | null,
): ScoringProfile {
  const skills = value?.skills;
  if (
    skills !== undefined &&
    (!Array.isArray(skills) ||
      skills.some(
        (s) =>
          !s ||
          typeof s.skillId !== 'string' ||
          typeof s.level !== 'number' ||
          !Number.isFinite(s.level) ||
          s.level < 0 ||
          s.level > 5,
      ))
  )
    throw new BadRequestException('Stored career profile is invalid');
  return {
    skills: (skills ?? []) as ScoringProfile['skills'],
    interests: vector(value?.interests, 5),
  };
}
export function scoringCareer(
  row: Awaited<ReturnType<CareerRepository['career']>>,
): ScoringCareer {
  const riasec = vector(row?.riasec, 7);
  if (!row || !riasec) throw new BadRequestException('Invalid career dataset');
  return {
    ...row,
    riasec,
    sourceKind: row.sourceKind === 'internal' ? 'internal' : 'external',
  };
}

export function careerView(
  {
    imageKey,
    skills,
    ...career
  }: Prisma.CareerGetPayload<{ include: typeof careerInclude }>,
  admin = false,
) {
  const route = admin ? 'admin/career-data' : 'careers';
  return {
    ...career,
    skills: skills.map((entry) => ({
      ...entry,
      skill: localizeSkill(entry.skill),
    })),
    imageUrl: imageKey
      ? `/api/v1/${route}/${encodeURIComponent(career.id)}/image?v=${career.revision}`
      : null,
  };
}

function localizedRun<T extends { items: Prisma.JsonValue }>(run: T) {
  if (!Array.isArray(run.items)) return run;
  return {
    ...run,
    items: run.items.map((item) => {
      if (
        !item ||
        typeof item !== 'object' ||
        Array.isArray(item) ||
        !Array.isArray(item.gaps)
      )
        return item;
      return {
        ...item,
        gaps: item.gaps.map((gap) => {
          if (
            !gap ||
            typeof gap !== 'object' ||
            Array.isArray(gap) ||
            typeof gap.skillId !== 'string'
          )
            return gap;
          const name =
            typeof gap.name === 'string'
              ? localizeSkill({ id: gap.skillId, name: gap.name }).name
              : localizedSkillName(gap.skillId);
          return name ? { ...gap, name } : gap;
        }),
      };
    }),
  };
}

@Injectable()
export class CareerService {
  constructor(private readonly repository: CareerRepository) {}
  async createCareer(
    input: CreateCareerInput,
    actor: number,
    draftId?: string,
  ) {
    validateCareerSource(
      input.sourceKind,
      input.sourceUrl,
      input.sourceVersion,
    );
    if (
      new Set(input.skills.map(({ skillId }) => skillId)).size !==
      input.skills.length
    )
      throw new BadRequestException('Kỹ năng bị trùng.');
    return careerView(
      await this.repository.createCareer(input, actor, draftId),
      true,
    );
  }
  async updateCareer(id: string, input: PatchCareerInput, actor: number) {
    if (input.active && input.riasec) validateCareerVector(input.riasec);
    return careerView(
      await this.repository.updateCareer(id, input, actor),
      true,
    );
  }
  async adminDetail(id: string) {
    const career = await this.repository.career(id, true);
    if (!career) throw new NotFoundException('Career not found');
    return careerView(career, true);
  }
  async list(query: CareerQuery, all = false) {
    if (!query.code) {
      const result = await this.repository.list(
        query.q?.trim() ?? '',
        query.page,
        query.limit,
        all,
      );
      return {
        ...result,
        items: result.items.map((row) => careerView(row, all)),
      };
    }
    // Six dimensions are JSON in sourced data; filter a bounded catalog in memory.
    const rows = await this.repository.published(all);
    const q = query.q?.trim().toLowerCase() ?? '';
    const matches = rows.filter(
      (r) =>
        (!q ||
          `${r.id} ${r.title} ${r.description}`.toLowerCase().includes(q) ||
          (!all && matchesLocalizedCareer(r, q))) &&
        codes
          .slice()
          .sort(
            (a, b) =>
              (vector(r.riasec, 7)?.[b] ?? 0) - (vector(r.riasec, 7)?.[a] ?? 0),
          )[0] === query.code,
    );
    return {
      items: matches
        .slice((query.page - 1) * query.limit, query.page * query.limit)
        .map((row) => careerView(row, all)),
      total: matches.length,
      page: query.page,
      limit: query.limit,
    };
  }
  async skills() {
    return (await this.repository.skills()).map(localizeSkill);
  }
  async detail(id: string) {
    const row = await this.repository.career(id);
    if (!row) throw new NotFoundException('Career not found');
    return careerView(row);
  }
  async profile(userId: number) {
    return (
      (await this.repository.profile(userId)) ?? {
        userId,
        revision: 0,
        skills: [],
        interests: null,
        targetCareerId: null,
      }
    );
  }
  async saveProfile(userId: number, input: CareerProfileInput) {
    const ids = new Set(input.skills.map((s) => s.skillId));
    const known = new Set((await this.repository.skills()).map((s) => s.id));
    if (
      ids.size !== input.skills.length ||
      [...ids].some((id) => !known.has(id))
    )
      throw new BadRequestException('Unknown or duplicate skill');
    return this.repository.saveProfile(userId, input);
  }
  async recommend(userId: number, attemptId: number) {
    const [attempt, profile, careers] = await Promise.all([
      this.repository.attempt(userId, attemptId),
      this.repository.profile(userId),
      this.repository.published(),
    ]);
    if (!attempt?.result)
      throw new NotFoundException('Completed owned assessment required');
    const scores: Vector = {
      R: attempt.result.scoreR,
      I: attempt.result.scoreI,
      A: attempt.result.scoreA,
      S: attempt.result.scoreS,
      E: attempt.result.scoreE,
      C: attempt.result.scoreC,
    };
    const normalized = normalizeSnapshot(attempt.snapshots?.snapshot, scores);
    if (!normalized) {
      const snapshot = attempt.snapshots?.snapshot as {
        scale?: unknown;
        questions?: { type?: unknown; answerValue?: unknown }[];
      } | null;
      const questions = snapshot?.questions;
      if (snapshot?.scale === 'likert5' && Array.isArray(questions)) {
        const missing = codes.filter(
          (code) =>
            !questions.some(
              (row) =>
                row?.type === code &&
                [0, 1, 2, 3, 4].includes(row.answerValue as number),
            ),
        );
        if (missing.length)
          throw new BadRequestException({
            code: 'ASSESSMENT_GROUPS_UNANSWERED',
            message: `Recommendation requires at least one scored answer in each RIASEC group. Missing groups: ${missing.join(', ')}.`,
            groups: missing,
          });
      }
      throw new BadRequestException(
        'Comparable assessment snapshot required for recommendation',
      );
    }
    if (!careers.length)
      throw new BadRequestException('Career dataset has not been imported');
    const data = profileData(profile);
    const items = rankHollandCareers(
      normalized,
      data,
      careers.map(scoringCareer),
    );
    const run = await this.repository.createRun({
      userId,
      attemptId,
      algorithmVersion,
      input: {
        scores,
        normalized,
        profileRevision: profile?.revision ?? 0,
        profile: data,
        catalog: careers.map((c) => ({
          id: c.id,
          revision: c.revision,
          sourceVersion: c.sourceVersion,
        })),
      } as unknown as Prisma.InputJsonValue,
      items: items as unknown as Prisma.InputJsonValue,
    });
    return this.withAttemptNumber(userId, localizedRun(run));
  }
  async latest(userId: number) {
    const run = await this.repository.latestRun(userId);
    return run ? this.withAttemptNumber(userId, localizedRun(run)) : run;
  }
  async run(userId: number, id: string) {
    const run = await this.repository.run(userId, id);
    if (!run) throw new NotFoundException('Recommendation not found');
    return this.withAttemptNumber(userId, localizedRun(run));
  }
  private async withAttemptNumber<T extends { attemptId: number }>(
    userId: number,
    run: T,
  ): Promise<T & { attemptNumber?: number }> {
    const attemptNumber =
      typeof this.repository.attemptNumber === 'function'
        ? await this.repository.attemptNumber(userId, run.attemptId)
        : null;
    return attemptNumber ? { ...run, attemptNumber } : run;
  }
}
