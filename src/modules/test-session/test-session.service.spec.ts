import { ConfigService } from '@nestjs/config';
import { JourneyClient } from '../journey';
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

describe('one assessment per student', () => {
  function repository(attempts: { id: number; finishAt: Date | null }[]) {
    const created = jest.fn(async ({ data }: any) => ({ id: 99, ...data }));
    const tx = {
      attempt: { findMany: async () => attempts, create: created },
      question: {
        findMany: async () =>
          ['R', 'I', 'A', 'S', 'E', 'C'].flatMap((type, g) =>
            Array.from({ length: 6 }, (_, i) => ({
              id: g * 6 + i + 1,
              type,
              content: type,
              dimension: null,
            })),
          ),
      },
      priority: {
        findMany: async () =>
          ['R', 'I', 'A', 'S', 'E', 'C'].map((type, index) => ({
            type,
            priority: index + 1,
          })),
      },
    };
    const prisma = { $transaction: async (callback: any) => callback(tx) };
    return { repo: new SessionRepository(prisma as any), created };
  }
  it('refuses to start a second assessment once one is completed', async () => {
    const { repo, created } = repository([{ id: 3, finishAt: new Date() }]);
    await expect(repo.create(9)).rejects.toMatchObject({
      response: { code: 'ASSESSMENT_ALREADY_COMPLETED' },
    });
    expect(created).not.toHaveBeenCalled();
  });
  it('resumes the open draft instead of creating another', async () => {
    const draft = { id: 4, finishAt: null };
    const { repo, created } = repository([draft]);
    await expect(repo.create(9)).resolves.toBe(draft);
    expect(created).not.toHaveBeenCalled();
  });
  it('creates the first attempt with the pinned 36-question bank', async () => {
    const { repo, created } = repository([]);
    await repo.create(9);
    expect(created.mock.calls[0][0].data).toMatchObject({
      userId: 9,
      totalQuestions: 36,
      priorityOrder: 'RIASEC',
    });
  });
});

describe('"Làm lại từ đầu"', () => {
  function setup(
    config: Record<string, string> = { AI_HTTP_URL: 'https://ai.example.test' },
  ) {
    const order: string[] = [];
    const journey = new JourneyClient(
      new ConfigService({ AI_HTTP_URL: '', AI_WS_URL: '', ...config }),
    );
    const sessions = {
      removeAllForUser: jest.fn(async () => {
        order.push('db');
        return { attemptsRemoved: 1 };
      }),
    };
    const service = new TestSessionService(
      sessions as any,
      {} as any,
      {} as any,
      {} as any,
      journey as any,
    );
    return { service, journey, sessions, order };
  }
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    jest.spyOn(global, 'fetch').mockImplementation(fetchMock);
  });
  afterEach(() => jest.restoreAllMocks());
  it('erases the AI journey first, then the assessment and chats', async () => {
    const { service, order } = setup();
    fetchMock.mockImplementation(async () => {
      order.push('ai');
      return new Response('{"deleted":true}', { status: 200 });
    });
    await expect(service.resetMine(9)).resolves.toEqual({ attemptsRemoved: 1 });
    expect(order).toEqual(['ai', 'db']);
  });
  it.each([423, 503])(
    'deletes nothing here when AI-Service refuses (%i)',
    async (status) => {
      const { service, sessions } = setup();
      fetchMock.mockResolvedValue(new Response('{}', { status }));
      await expect(service.resetMine(9)).rejects.toMatchObject({ status });
      expect(sessions.removeAllForUser).not.toHaveBeenCalled();
    },
  );
  it('blocks local reset for an invalid AI erasure acknowledgement', async () => {
    const { service, sessions } = setup();
    fetchMock.mockResolvedValue(
      new Response('{"deleted":false}', { status: 200 }),
    );
    await expect(service.resetMine(9)).rejects.toMatchObject({ status: 503 });
    expect(sessions.removeAllForUser).not.toHaveBeenCalled();
  });
  it('blocks local reset when AI has WS but no HTTP endpoint', async () => {
    const { service, sessions } = setup({ AI_WS_URL: 'wss://ai.example.test' });
    await expect(service.resetMine(9)).rejects.toMatchObject({ status: 503 });
    expect(sessions.removeAllForUser).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('still resets local data when AI-Service is not configured (dev)', async () => {
    const { service, order } = setup({});
    await service.resetMine(9);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(order).toEqual(['db']);
  });
});

it("removes every table that references the student's attempts in one transaction", async () => {
  const calls: string[] = [];
  const model = (name: string) => ({
    deleteMany: async () => {
      calls.push(name);
      return { count: 1 };
    },
  });
  const tx = {
    attempt: {
      findMany: async () => [{ id: 1 }, { id: 2 }],
      deleteMany: async () => {
        calls.push('attempt');
      },
    },
    chatSession: model('chatSession'),
    recommendationRun: model('recommendationRun'),
    guestAssessmentClaim: model('guestAssessmentClaim'),
    answer: model('answer'),
    result: model('result'),
    snapShot: model('snapShot'),
  };
  const repo = new SessionRepository({
    $transaction: async (callback: any) => callback(tx),
  } as any);
  await expect(repo.removeAllForUser(9)).resolves.toEqual({
    attemptsRemoved: 2,
  });
  expect(calls.at(-1)).toBe('attempt');
  expect(calls).toEqual(
    expect.arrayContaining([
      'chatSession',
      'recommendationRun',
      'guestAssessmentClaim',
      'answer',
      'result',
      'snapShot',
    ]),
  );
});
