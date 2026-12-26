import { CareerService } from './career.service';
import { codes } from './domain/scoring';

it('reports unanswered groups separately from groups with scored zero answers', async () => {
  const createRun = jest.fn();
  const service = new CareerService({
    attempt: async () => ({
      result: {
        scoreR: 0,
        scoreI: 100,
        scoreA: 100,
        scoreS: 0,
        scoreE: 100,
        scoreC: 100,
      },
      snapshots: {
        snapshot: {
          scale: 'likert5',
          questions: codes.map((type, index) => ({
            id: index + 1,
            type,
            answerValue: type === 'R' ? null : type === 'S' ? 0 : 4,
          })),
        },
      },
    }),
    profile: async () => null,
    published: async () => [],
    createRun,
  } as never);
  await expect(service.recommend(1, 2)).rejects.toMatchObject({
    status: 400,
    response: { code: 'ASSESSMENT_GROUPS_UNANSWERED', groups: ['R'] },
  });
  expect(createRun).not.toHaveBeenCalled();
});
