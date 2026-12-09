import { ConflictException, NotFoundException } from '@nestjs/common';
import { CareerProgressRepository } from './career-progress.repository';

it('reopens later phases when regeneration adds a prerequisite and keeps their evidence', async () => {
  const tasks = [
    {
      id: 'project',
      skillId: '',
      kind: 'project',
      phase: 2,
      title: 'Project',
      position: 0,
      done: true,
      evidence: 'Portfolio',
    },
  ];
  const createMany = jest.fn();
  const repository = new CareerProgressRepository({
    $transaction: async (operation) =>
      operation({
        careerGoal: {
          findFirst: async () => ({ tasks }),
          updateMany: async () => ({ count: 1 }),
          findUniqueOrThrow: async () => ({}),
        },
        goalTask: { deleteMany: async () => ({}), createMany },
      }),
  } as any);

  await repository.regenerate(1, 'goal', 1, {}, [
    {
      skillId: 'skill',
      kind: 'practice',
      phase: 1,
      title: 'New prerequisite',
      position: 0,
    },
    { skillId: '', kind: 'project', phase: 2, title: 'Project', position: 1 },
  ]);

  expect(createMany).toHaveBeenCalledWith({
    data: [
      expect.objectContaining({ done: false }),
      expect.objectContaining({ done: false, evidence: 'Portfolio' }),
    ],
  });
});

it('preserves completed tasks when dynamic task wording changes and updates goal title', async () => {
  const tasks = [
    {
      id: 'explore',
      skillId: '',
      kind: 'explore',
      phase: 0,
      title: 'Tìm hiểu nghề: Khoa học, Viết',
      position: 0,
      done: true,
      evidence: 'Đã đọc mô tả nghề',
    },
    {
      id: 'practice-1',
      skillId: '2.A.1.f',
      kind: 'practice',
      phase: 1,
      title: 'Luyện Khoa học: mức tự đánh giá 2.0 → mức tham khảo 3.5',
      position: 1,
      done: true,
      evidence: 'Đã làm thí nghiệm',
    },
  ];
  const updateMany = jest.fn(async () => ({ count: 1 }));
  const createMany = jest.fn();
  const repository = new CareerProgressRepository({
    $transaction: async (operation) =>
      operation({
        careerGoal: {
          findFirst: async () => ({ tasks }),
          updateMany,
          findUniqueOrThrow: async () => ({}),
        },
        goalTask: { deleteMany: async () => ({}), createMany },
      }),
  } as any);

  await repository.regenerate(
    1,
    'goal',
    1,
    {},
    [
      {
        skillId: '',
        kind: 'explore',
        phase: 0,
        title: 'Tìm hiểu nghề: Viết, Khoa học (reordered)',
        position: 0,
      },
      {
        skillId: '2.A.1.f',
        kind: 'practice',
        phase: 1,
        title: 'Luyện Khoa học: mức tự đánh giá 3.0 → mức tham khảo 3.5',
        position: 1,
      },
    ],
    'Nhà khoa học đất và cây trồng',
  );

  expect(updateMany).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ title: 'Nhà khoa học đất và cây trồng' }),
    }),
  );
  expect(createMany).toHaveBeenCalledWith({
    data: [
      expect.objectContaining({ id: 'explore', done: true }),
      expect.objectContaining({ id: 'practice-1', done: true }),
    ],
  });
});

it('lists every owned goal and looks up an older goal by owner and ID', async () => {
  const goals = Array.from({ length: 51 }, (_, index) => ({
    id: String(index),
  }));
  const findMany = jest.fn<Promise<typeof goals>, [unknown]>(async () => goals);
  const findFirst = jest.fn(async () => ({ careerId: 'old-career' }));
  const repository = new CareerProgressRepository({
    careerGoal: { findMany, findFirst },
  } as any);
  await expect(repository.goals(1)).resolves.toHaveLength(51);
  expect(findMany.mock.calls[0][0]).not.toHaveProperty('take');
  await expect(repository.goalCareer(1, '50')).resolves.toEqual({
    careerId: 'old-career',
  });
  expect(findFirst).toHaveBeenCalledWith({
    where: { userId: 1, id: '50' },
    select: { careerId: true },
  });
});

it('deletes only an owned goal at the expected revision', async () => {
  const findFirst = jest.fn();
  const deleteMany = jest.fn();
  const repository = new CareerProgressRepository({
    $transaction: async (operation) =>
      operation({
        careerGoal: { findFirst, deleteMany },
      }),
  } as any);

  findFirst.mockResolvedValueOnce({ id: 'goal' });
  deleteMany.mockResolvedValueOnce({ count: 1 });
  await expect(repository.remove(1, 'goal', 2)).resolves.toEqual({
    id: 'goal',
    deleted: true,
  });
  expect(deleteMany).toHaveBeenCalledWith({
    where: { id: 'goal', userId: 1, revision: 2 },
  });

  findFirst.mockResolvedValueOnce(null);
  await expect(repository.remove(1, 'goal', 2)).rejects.toThrow(
    NotFoundException,
  );
  expect(deleteMany).toHaveBeenCalledTimes(1);

  findFirst.mockResolvedValueOnce({ id: 'goal' });
  deleteMany.mockResolvedValueOnce({ count: 0 });
  await expect(repository.remove(1, 'goal', 1)).rejects.toThrow(
    ConflictException,
  );
});
