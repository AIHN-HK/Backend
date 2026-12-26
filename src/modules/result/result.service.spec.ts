import { ResultRepository } from './result.repository';
import { ResultService } from './result.service';

it('scopes result and snapshot reads to the owner and returns identical 404 errors', async () => {
  const findUnique = jest.fn(async () => null);
  const repository = new ResultRepository({
    result: { findUnique },
    snapShot: { findUnique },
  } as never);
  const service = new ResultService(repository, null);
  for (const read of [
    service.Getsnapshot(9, 1),
    service.getResultRanking(9, 1),
    service.getAnalyzeResultsByAttemptId(9, 1),
  ]) {
    await expect(read).rejects.toMatchObject({
      status: 404,
      message: 'Không tìm thấy kết quả.',
    });
  }
  expect(findUnique).toHaveBeenCalledTimes(3);
  for (const call of findUnique.mock.calls) {
    expect(call).toEqual([
      expect.objectContaining({
        where: { attemptId: 9, attempt: { userId: 1 } },
      }),
    ]);
  }
});

it.each([
  ['topCode', 100],
  ['hollandCase', 0],
])('returns 404 when %s analysis rows are missing', async (table, scoreR) => {
  const findMany = jest.fn(async () => []);
  const repository = new ResultRepository({
    result: {
      findUnique: async () => ({
        topCode: 'RIA',
        scoreR,
        scoreI: 0,
        scoreA: 0,
        scoreS: 0,
        scoreE: 0,
        scoreC: 0,
        attempt: { finishAt: new Date() },
      }),
    },
    [table]: { findMany },
  } as never);
  await expect(
    new ResultService(repository, null).getAnalyzeResultsByAttemptId(9, 1),
  ).rejects.toMatchObject({ status: 404 });
  expect(findMany).toHaveBeenCalledTimes(1);
});
