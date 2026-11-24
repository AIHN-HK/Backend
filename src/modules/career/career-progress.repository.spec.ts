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
