import 'reflect-metadata';
import { CareerService } from './career.service';
import { CareerRepository } from './career.repository';

describe('career publishing rules', () => {
  const input = {
    title: 'Nghề nội bộ',
    description: 'Mô tả',
    sourceKind: 'internal' as const,
    sourceVersion: 'Biên tập nội bộ',
    skills: [],
    tasks: [],
    riasec: { R: 1, I: 7, A: 2, S: 1, E: 2, C: 3 },
  };
  const service = new CareerService({} as CareerRepository);
  it('uses the draft UUID supplied by the client to reconcile an interrupted creation', async () => {
    const create = jest.fn(async () => ({
      id: '9d80d6d9-c2ed-449d-88aa-a1c4bb03462d',
    }));
    const repository = new CareerRepository({
      $transaction: async (run) =>
        run({
          skill: { count: async () => 0 },
          career: { create },
          adminAuditLog: { create: async () => ({}) },
        }),
    } as any);
    const id = '9d80d6d9-c2ed-449d-88aa-a1c4bb03462d';
    await repository.createCareer(input, 1, id);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ id, active: false }),
      }),
    );
  });
  it('rejects flat interest vectors before publication', async () => {
    await expect(
      service.updateCareer(
        '15-1252.00',
        {
          ...input,
          revision: 1,
          active: true,
          riasec: { R: 1, I: 1, A: 1, S: 1, E: 1, C: 1 },
        },
        1,
      ),
    ).rejects.toThrow('RIASEC');
  });
  it('rejects external sources without a URL', async () => {
    await expect(
      service.createCareer({ ...input, sourceKind: 'external' }, 1),
    ).rejects.toThrow('nguồn HTTPS');
  });
  it('rejects duplicate skill requirements', async () => {
    const skill = { skillId: 'programming', importance: 3, level: 2 };
    await expect(
      service.createCareer({ ...input, skills: [skill, skill] }, 1),
    ).rejects.toThrow('bị trùng');
  });
});

it('allows saving skills while retaining an existing hidden career target', async () => {
  const saved = { targetCareerId: '15-1252.00' };
  const updateMany = jest.fn(async () => ({ count: 1 }));
  const repository = new CareerRepository({
    $transaction: async (run) =>
      run({
        career: { findFirst: async () => null },
        careerProfile: {
          findUnique: async () => saved,
          updateMany,
          findUniqueOrThrow: async () => saved,
        },
      }),
  } as any);
  const input = {
    revision: 2,
    targetCareerId: saved.targetCareerId,
    skills: [],
    interests: null,
  };
  await expect(repository.saveProfile(1, input)).resolves.toBe(saved);
  await expect(
    repository.saveProfile(1, { ...input, targetCareerId: '15-1252.01' }),
  ).rejects.toMatchObject({ status: 404 });
  expect(updateMany).toHaveBeenCalledTimes(1);
});
