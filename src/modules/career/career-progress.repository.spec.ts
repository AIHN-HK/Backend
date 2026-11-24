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
