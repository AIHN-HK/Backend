import { SessionRepository } from './test-session.repository';
import { AttemptRepository } from '../attempt';
import { TestSessionService } from './test-session.service';

describe('authoritative history pagination', () => {
  const read = jest.fn(async () => []);
  const service = new TestSessionService(
    {} as any,
    { getAttemptHistory: read } as any,
    {} as any,
    {} as any,
  );
  beforeEach(() => read.mockClear());

  it('fetches each page size independently and sees a later submission', async () => {
    await service.getHistoryUser(9, 1);
    await service.getHistoryUser(9, 20);
    await service.getHistoryUser(9, 1);
    expect(read.mock.calls.map((call: any) => call.slice(0, 2))).toEqual([
      [9, 1],
      [9, 20],
      [9, 1],
    ]);
  });
  it.each([0, -1, 51, 1.5, Infinity])(
    'rejects invalid limit %p before reading DB',
    async (limit) => {
      await expect(service.getHistoryUser(9, limit)).rejects.toMatchObject({
        status: 400,
      });
      expect(read).not.toHaveBeenCalled();
    },
  );
  it.each([
    ['2026-10-13T12:00:00.000Z', undefined],
    [undefined, 1],
    ['not-a-date', 1],
    ['2026-10-13T12:00:00.000Z', -1],
  ])('rejects incomplete/invalid cursor %p %p', async (date, id) => {
    await expect(service.getHistoryUser(9, 10, date, id)).rejects.toMatchObject(
      { status: 400 },
    );
    expect(read).not.toHaveBeenCalled();
  });
});

it('orders completed attempts and the next-page boundary by finish time', async () => {
  const findMany = jest.fn(async () => []);
  const repository = new AttemptRepository({ attempt: { findMany } } as any);
  const finishAt = new Date('2026-11-24T09:00:00Z');
  await repository.getAttemptHistory(9, 5, finishAt, 2);
  expect(findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      orderBy: [{ finishAt: 'desc' }, { id: 'desc' }],
      where: expect.objectContaining({
        userId: 9,
        OR: [{ finishAt: { lt: finishAt } }, { finishAt, id: { lt: 2 } }],
      }),
    }),
  );
});

it('deletes only the current owner’s unfinished draft, and accepts repeated requests', async () => {
  const deleteMany = jest.fn(async () => ({ count: 0 }));
  const repository = new SessionRepository({ attempt: { deleteMany } } as any);
  await repository.removeDraft(3, 9);
  await repository.removeDraft(3, 9);
  expect(deleteMany).toHaveBeenCalledTimes(2);
  expect(deleteMany).toHaveBeenCalledWith({
    where: { id: 3, userId: 9, finishAt: null, result: null },
  });
});
