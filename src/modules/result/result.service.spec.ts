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
